'use strict';
// [2026-11-29] b450 — tranzactiile Bybit pentru monedele ICHNOS care nu sunt in fluxul principal.
// Socket SEPARAT, doar `publicTrade`: fluxul principal (bybitFeed) hraneste si tranzactionarea,
// deci monedele astea nu au voie sa ajunga acolo. Aici datele merg numai la footprint.
const WebSocket = require('ws');

const URL = 'wss://stream.bybit.com/v5/public/linear';
const PING_MS = 20_000;
const SILENT_MS = 60_000;          // fara niciun mesaj (nici pong) → legatura moarta
const BACKOFF_MIN = 1000, BACKOFF_MAX = 60_000;

let _ws = null, _symbols = [], _onTrade = null, _Impl = WebSocket;
let _ping = null, _retry = null, _backoff = BACKOFF_MIN, _last = 0, _stopped = true;

function _log(level, msg) { try { require('./logger')[level]('ICHNOS', msg); } catch (_) { /* */ } }

function _connect() {
    if (_stopped) return;
    let ws;
    try { ws = new _Impl(URL); } catch (e) { _log('warn', 'feed alt: ' + e.message); return _again(); }
    _ws = ws;
    _last = Date.now();
    ws.on('open', () => {
        _backoff = BACKOFF_MIN; _last = Date.now();
        const args = _symbols.map((s) => 'publicTrade.' + s);
        for (let i = 0; i < args.length; i += 10) ws.send(JSON.stringify({ op: 'subscribe', args: args.slice(i, i + 10) }));
    });
    ws.on('message', (raw) => {
        _last = Date.now();
        try {
            const msg = JSON.parse(raw.toString());
            if (typeof msg.topic !== 'string' || !msg.topic.startsWith('publicTrade.')) return;
            for (const t of require('./bybitFeed')._normalizeTrade(msg)) _onTrade(t);
        } catch (_) { /* un mesaj stricat nu opreste fluxul */ }
    });
    ws.on('error', (e) => _log('warn', 'feed alt: ' + e.message));
    ws.on('close', () => { if (ws === _ws) { _ws = null; _again(); } });
    clearInterval(_ping);
    _ping = setInterval(() => {
        if (Date.now() - _last > SILENT_MS) { try { ws.terminate(); } catch (_) { /* */ } return; }
        try { if (ws.readyState === 1) ws.send(JSON.stringify({ op: 'ping' })); } catch (_) { /* */ }
    }, PING_MS);
    if (_ping.unref) _ping.unref();
}

function _again() {
    clearInterval(_ping); _ping = null;
    if (_stopped) return;
    clearTimeout(_retry);
    _retry = setTimeout(_connect, _backoff);
    if (_retry.unref) _retry.unref();
    _backoff = Math.min(_backoff * 2, BACKOFF_MAX);
}

function start(symbols, onTrade, opts = {}) {
    if (!_stopped || !symbols.length) return;
    _stopped = false;
    _symbols = [...symbols];
    _onTrade = onTrade;
    _Impl = opts.WebSocket || WebSocket;
    _backoff = BACKOFF_MIN;
    _connect();
}

function stop() {
    _stopped = true;
    clearInterval(_ping); clearTimeout(_retry); _ping = _retry = null;
    const ws = _ws; _ws = null;
    if (ws) { try { ws.close(); } catch (_) { /* */ } }
}

module.exports = { start, stop };
