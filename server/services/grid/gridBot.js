'use strict';
// ════════════════════════════════════════════════════════════════════════════
// [b510] ZEUS GRID pas 2 — botul pe DEMO, pe SERVER (merge cu telefonul inchis).
//
// Ordinele sunt VIRTUALE: nimic nu ajunge la Binance. Pretul vine din lumanarile de 1 minut
// (prin proxy-ul chartului: cache comun, poarta cu greutate). Se folosesc doar lumanarile
// INCHISE, parcurse ca drum O→L→H→C / O→H→L→C — exact ca simulatorul, cu acelasi motor
// (gridEngine). Lumanarea in formare NU se foloseste: ar fi umpluta de doua ori.
// Starea motorului sta in baza (grid_bots.state_json) → dupa restart botul continua de unde
// a ramas si recupereaza lumanarile pierdute (cate 1000 pe tick).
// Un bot pornit pe mediu, pe cont. TESTNET/LIVE: pasii urmatori.
// ════════════════════════════════════════════════════════════════════════════
const engine = require('./gridEngine');
const proxy = require('../../routes/marketProxy');
const { db } = require('../database');

const MIN = 60000;
const TICK_MS = 20000;
const MAX_CATCHUP = 1000;
const MAX_RUNNING = 500;            // plafon pe tot serverul (greutate Binance, memorie)
const START_THROTTLE_MS = 5000;
const ENVS_READY = new Set(['demo', 'testnet', 'live']); // [b514] TESTNET/LIVE → gridReal (ordine pe Binance)
const SYMBOL_RE = /^[A-Z0-9]{2,20}USDT$/;
const MAKER_FEE = 0.0002, TAKER_FEE = 0.0005;

let _timer = null;
let _ticking = false;
const _lastStart = new Map();

function _log(level, msg) { try { require('../logger')[level]('GRID', msg); } catch (_) { /* */ } }

let _st = null;
function _s() {
    if (_st) return _st;
    _st = {
        insert: db.prepare('INSERT INTO grid_bots (user_id, env, symbol, status, params_json, state_json, start_price, last_ts, last_price, created_at, updated_at)'
            + " VALUES (?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?)"),
        running: db.prepare("SELECT * FROM grid_bots WHERE status = 'running' AND env = 'demo' ORDER BY id"), // [b514] doar DEMO; TESTNET/LIVE au bucla lor (gridReal)
        runningFor: db.prepare("SELECT id FROM grid_bots WHERE user_id = ? AND env = ? AND status = 'running'"),
        countRunning: db.prepare("SELECT COUNT(*) AS n FROM grid_bots WHERE status = 'running'"),
        byId: db.prepare('SELECT * FROM grid_bots WHERE id = ?'),
        save: db.prepare('UPDATE grid_bots SET state_json = ?, last_ts = ?, last_price = ?, updated_at = ? WHERE id = ?'),
        stop: db.prepare("UPDATE grid_bots SET status = 'stopped', stop_reason = ?, state_json = ?, last_price = ?, stopped_at = ?, updated_at = ? WHERE id = ?"),
        mine: db.prepare("SELECT * FROM grid_bots WHERE user_id = ? ORDER BY (status = 'running') DESC, id DESC LIMIT 10"),
        fill: db.prepare('INSERT INTO grid_fills (bot_id, user_id, ts, kind, grid, action, price, qty, pnl, fee) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
        fills: db.prepare('SELECT ts, kind, grid, action, price, qty, pnl, fee FROM grid_fills WHERE bot_id = ? ORDER BY id DESC LIMIT 40'),
        // [b514] si botii opriti care inca TIN pozitia pe bursa (holding) tin lacatele AT/ARES
        runningOf: db.prepare("SELECT id, env, symbol FROM grid_bots WHERE user_id = ? AND (status = 'running' OR holding = 1) ORDER BY id"),
        runningRowsOf: db.prepare("SELECT * FROM grid_bots WHERE user_id = ? AND status = 'running' AND env = 'demo'"),
    };
    return _st;
}

function _num(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
}

function parseParams(b) {
    return {
        lower: _num(b.lower), upper: _num(b.upper), grids: _num(b.grids),
        spacing: b.spacing === 'geometric' ? 'geometric' : 'arithmetic',
        direction: ['neutral', 'long', 'short'].includes(b.direction) ? b.direction : 'neutral',
        investment: _num(b.investment), leverage: _num(b.leverage) ?? 1,
        stopLoss: _num(b.stopLoss), takeProfit: _num(b.takeProfit),
        makerFee: MAKER_FEE, takerFee: TAKER_FEE,
    };
}

const _envName = (e) => (e === 'demo' ? 'DEMO' : e === 'testnet' ? 'TESTNET' : 'LIVE');

/** Ultimele 2 lumanari de 1m: [ultima inchisa, cea in formare]. */
async function _latest(symbol) {
    const rows = await proxy.fetchKlines(symbol, '1m', 2);
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const last = rows[rows.length - 1];
    return { price: +last[4], formingOpen: +last[0] };
}

// ── [b511] LACATELE ────────────────────────────────────────────────────────────
// Cerute de operator: grid pornit pe un mediu → AT (pe acel mediu) si ARES (pe tot contul — ARES nu are
// mediu propriu) au lacat; si invers. Aplicate pe SERVER (serverAT.toggleActive, serverAres.setAresActive,
// start de mai jos), ca un al doilea telefon/tab sa nu le poata ocoli. Mesajele spun DE CE si CE faci.
const _ENVS_OF_AT_MODE = { demo: ['demo'], live: ['testnet', 'live'] };

/** Botii pornit ai contului: [{id, env, symbol}] (folosit si in starea AT trimisa clientului). */
function runningFor(uid) {
    try { return _s().runningOf.all(uid); } catch (_) { return []; }
}

/** De ce nu se poate arma AT pe `mode` ('demo'|'live'), sau null. */
function atBlockReason(uid, mode) {
    const envs = _ENVS_OF_AT_MODE[mode === 'live' ? 'live' : 'demo'];
    const b = runningFor(uid).find((r) => envs.includes(r.env));
    if (!b) return null;
    const E = _envName(b.env);
    return `Zeus Grid is running on ${b.symbol} (${E}). AutoTrade is locked on ${E} while the grid runs, so two engines never trade the same money. To use AutoTrade here, stop the grid in Zeus Grid.`;
}

/** De ce nu se poate porni ARES, sau null. */
function aresBlockReason(uid) {
    const b = runningFor(uid)[0];
    if (!b) return null;
    return `Zeus Grid is running on ${b.symbol} (${_envName(b.env)}). ARES is locked while a grid runs on this account, so two engines never trade the same money. Stop the grid in Zeus Grid, then turn ARES on.`;
}

/** Kill switch: opreste pe loc toti botii contului (ordinele se anuleaza; pozitia virtuala ramane). */
function haltAll(uid, reason = 'kill_switch', now = Date.now()) {
    const S = _s();
    let n = 0;
    for (const row of S.runningRowsOf.all(uid)) {
        try {
            const state = JSON.parse(row.state_json);
            state.stopped = reason;
            S.stop.run(reason, JSON.stringify(state), row.last_price, now, now, row.id);
            require('./gridNotify').stopped(row, reason, row.last_price, now);
            n++;
        } catch (err) { _log('error', `halt bot ${row.id}: ${err && err.message}`); }
    }
    // [b514] botii de pe bursa: anularea ordinelor merge asincron (pozitia ramane cu STOP-ul ei)
    try { n += require('./gridReal').haltAll(uid, reason); } catch (err) { _log('error', `halt real uid=${uid}: ${err && err.message}`); }
    if (n) _log('warn', `halted ${n} bot(s) uid=${uid}: ${reason}`);
    return n;
}

/** Ce il opreste pe utilizator sa porneasca un grid pe `env`, sau null. */
function _startBlock(uid, env) {
    let at = null, ares = null;
    try { at = require('../serverAT'); } catch (_) { at = null; }
    try { ares = require('../serverAres'); } catch (_) { ares = null; }
    const E = _envName(env);
    if (at && typeof at.isKillActive === 'function' && at.isKillActive(uid)) {
        return { code: 'KILL_ACTIVE', error: 'The kill switch is active on this account. Reset it in AutoTrade before starting a grid.' };
    }
    if (ares && typeof ares.getAresActive === 'function' && ares.getAresActive(uid) === true) {
        return { code: 'ARES_ACTIVE', error: 'ARES is ON for this account, so Zeus Grid is locked — two engines would trade the same money. Turn ARES OFF first (ARES panel), then start the grid.' };
    }
    const mode = env === 'demo' ? 'demo' : 'live';
    if (at && typeof at.isATArmedFor === 'function' && at.isATArmedFor(uid, mode)) {
        return { code: 'AT_ACTIVE', error: `AutoTrade is armed on ${E}, so Zeus Grid is locked there — two engines would trade the same money. Disarm AutoTrade first (AutoTrade → Disarm), then start the grid.` };
    }
    return null;
}

async function start(uid, body, now = Date.now()) {
    const b = body || {};
    const env = String(b.env || '').toLowerCase();
    if (!ENVS_READY.has(env)) return { ok: false, status: 400, error: 'Pick DEMO, TESTNET or LIVE' };
    const symbol = String(b.symbol || '').toUpperCase();
    if (!SYMBOL_RE.test(symbol)) return { ok: false, status: 400, error: 'Pick a USDT futures symbol' };
    const p = parseParams(b);
    if ([p.stopLoss, p.takeProfit].some((x) => Number.isNaN(x))) return { ok: false, status: 400, error: 'Enter a valid stop-loss / take-profit' };
    const v = engine.validate(p);
    if (!v.ok) return { ok: false, status: 400, error: v.error };
    const S = _s();
    if (S.runningFor.get(uid, env)) return { ok: false, status: 409, error: 'A Zeus Grid bot is already running on ' + _envName(env) + ' — stop it first' };
    const block = _startBlock(uid, env);
    if (block) return { ok: false, status: 423, code: block.code, error: block.error };
    if (S.countRunning.get().n >= MAX_RUNNING) return { ok: false, status: 503, error: 'Zeus Grid is at capacity right now — try again later' };
    if (now - (_lastStart.get(uid) || 0) < START_THROTTLE_MS) return { ok: false, status: 429, error: 'Please wait a moment' };
    _lastStart.set(uid, now);

    const cur = await _latest(symbol);
    if (!cur || !(cur.price > 0)) return { ok: false, status: 502, error: 'No live price for ' + symbol + ' right now' };
    if (env !== 'demo') {
        // [b514] ordine reale pe Binance (TESTNET/LIVE)
        const r = await require('./gridReal').start(uid, env, symbol, p, cur.price, now);
        if (!r.ok) return r;
        return { ok: true, bot: summarize(S.byId.get(r.id)) };
    }
    const state = engine.init(p, cur.price);
    const info = S.insert.run(uid, env, symbol, JSON.stringify(p), JSON.stringify(state), cur.price, cur.formingOpen, cur.price, now, now);
    _log('info', `start uid=${uid} env=${env} ${symbol} ${p.direction} ${p.lower}-${p.upper} x${p.grids} @${cur.price}`);
    return { ok: true, bot: summarize(S.byId.get(info.lastInsertRowid)) };
}

/** Avanseaza un bot pe lumanarile inchise primite. Scrie umplerile; il opreste daca motorul s-a oprit. */
function _advance(row, candles, closedUpTo, now) {
    const S = _s();
    const state = JSON.parse(row.state_json);
    let last = row.last_price, lastTs = row.last_ts;
    const events = [];
    for (const c of candles) {
        const t = +c[0];
        if (t <= lastTs || t > closedUpTo) continue;
        for (const pt of engine.pathOf(c)) {
            engine.move(state, last, pt, (e) => events.push({ ...e, ts: t + MIN }));
            last = pt;
            if (state.stopped) break;
        }
        lastTs = t;
        if (state.stopped) break;
    }
    // [b515] iesirea din interval / revenirea → telefon (o data pe schimbare)
    const gn = require('./gridNotify');
    const oorChanged = !state.stopped && lastTs !== row.last_ts && gn.range(row, state, JSON.parse(row.params_json), last, now);
    if (lastTs === row.last_ts && events.length === 0 && !oorChanged) return row;
    const write = db.transaction(() => {
        for (const e of events) S.fill.run(row.id, row.user_id, e.ts, e.kind, e.grid ?? null, e.action ?? null, e.price, e.qty ?? null, e.pnl ?? null, e.fee ?? null);
        if (state.stopped) S.stop.run(state.stopped, JSON.stringify(state), last, now, now, row.id);
        else S.save.run(JSON.stringify(state), lastTs, last, now, row.id);
    });
    write();
    if (state.stopped) {
        _log('warn', `bot ${row.id} uid=${row.user_id} stopped: ${state.stopped} @${last}`);
        gn.stopped(row, state.stopped, last, now);
    }
    return S.byId.get(row.id);
}

async function _candlesFor(symbol, fromTs, closedUpTo) {
    const need = Math.round((closedUpTo - fromTs) / MIN);
    if (need <= 0) return [];
    if (need <= 1) return (await proxy.fetchKlines(symbol, '1m', 2)) || [];
    const end = Math.min(fromTs + MAX_CATCHUP * MIN, closedUpTo + MIN) - 1;
    return (await proxy.fetchKlines(symbol, '1m', Math.min(MAX_CATCHUP, need), end)) || [];
}

async function tick(now = Date.now()) {
    if (_ticking) return;
    _ticking = true;
    try {
        const rows = _s().running.all();
        if (rows.length === 0) return;
        const closedUpTo = Math.floor(now / MIN) * MIN - MIN; // openTime-ul ultimei lumanari INCHISE
        const bySym = new Map();
        for (const r of rows) { if (!bySym.has(r.symbol)) bySym.set(r.symbol, []); bySym.get(r.symbol).push(r); }
        for (const [symbol, bots] of bySym) {
            const from = Math.min(...bots.map((r) => r.last_ts)); // putini boti pe moneda — nu o lista mare
            if (from >= closedUpTo) continue;
            let candles;
            try { candles = await _candlesFor(symbol, from, closedUpTo); } catch (err) { _log('warn', `klines ${symbol}: ${err && err.message}`); continue; }
            candles = candles.filter((c) => +c[0] > from && +c[0] <= closedUpTo).sort((a, b) => a[0] - b[0]);
            if (candles.length === 0) continue;
            for (const r of bots) {
                try { _advance(r, candles, closedUpTo, now); } catch (err) { _log('error', `advance bot ${r.id}: ${err && err.message}`); }
            }
        }
    } finally {
        _ticking = false;
    }
}

async function stop(uid, botId, mode, now = Date.now()) {
    const S = _s();
    let row = S.byId.get(Number(botId));
    if (!row || row.user_id !== uid) return { ok: false, status: 404, error: 'Bot not found' };
    if (row.status !== 'running') return { ok: false, status: 409, error: 'This bot is already stopped' };
    if (row.env !== 'demo') {
        // [b514] pe bursa: anuleaza ordinele; 'close' inchide si pozitia la piata
        const r = await require('./gridReal').stop(uid, row, mode === 'close' ? 'close' : 'cancel', null, now);
        if (!r.ok) return r;
        return { ok: true, bot: summarize(S.byId.get(row.id)) };
    }
    // intai lumanarile inchise ramase, ca oprirea sa porneasca din starea la zi
    const closedUpTo = Math.floor(now / MIN) * MIN - MIN;
    try {
        if (row.last_ts < closedUpTo) row = _advance(row, await _candlesFor(row.symbol, row.last_ts, closedUpTo), closedUpTo, now);
    } catch (_) { /* oprim oricum */ }
    if (row.status !== 'running') return { ok: true, bot: summarize(row) };
    const state = JSON.parse(row.state_json);
    let price = row.last_price;
    try { const cur = await _latest(row.symbol); if (cur && cur.price > 0) price = cur.price; } catch (_) { /* ultimul pret cunoscut */ }
    const close = mode === 'close';
    const reason = close ? 'manual_close' : 'manual_cancel';
    db.transaction(() => {
        if (close) {
            const r = engine.closeAll(state, price, reason);
            if (r.qty !== 0) S.fill.run(row.id, row.user_id, now, 'manual_close', null, r.qty > 0 ? 'sell' : 'buy', price, Math.abs(r.qty), r.pnl, r.fee);
        } else {
            state.stopped = reason; // ordinele se anuleaza; pozitia (virtuala) ramane, aratata la pretul opririi
        }
        S.stop.run(reason, JSON.stringify(state), price, now, now, row.id);
    })();
    _log('info', `stop bot ${row.id} uid=${uid} ${reason} @${price}`);
    return { ok: true, bot: summarize(S.byId.get(row.id)) };
}

function _markPrice(row) {
    if (row.status === 'running') {
        try {
            const t = require('../marketCache').get('ticker', 'binance:' + row.symbol);
            const p = Number(t && t.price);
            if (Number.isFinite(p) && p > 0) return p;
        } catch (_) { /* */ }
    }
    return row.last_price;
}

function summarize(row) {
    const s = JSON.parse(row.state_json);
    const p = JSON.parse(row.params_json);
    const mark = _markPrice(row);
    const unr = engine.unrealized(s, mark);
    const pend = row.status === 'running' ? engine.pendingOrders(s) : [];
    return {
        id: row.id, env: row.env, symbol: row.symbol, status: row.status, stopReason: row.stop_reason,
        params: { lower: p.lower, upper: p.upper, grids: p.grids, spacing: p.spacing, direction: p.direction, investment: p.investment, leverage: p.leverage, stopLoss: p.stopLoss, takeProfit: p.takeProfit },
        startPrice: row.start_price, markPrice: mark, levels: s.levels, qtyPerGrid: s.qty,
        gridProfit: s.realized, closePnl: s.closePnl, fees: s.fees, unrealized: unr,
        netPnl: s.realized + s.closePnl - s.fees + unr, netPct: ((s.realized + s.closePnl - s.fees + unr) / p.investment) * 100,
        cycles: s.cycles, buys: s.buys, sells: s.sells, position: engine.position(s),
        buyOrders: pend.filter((o) => o.action === 'buy').map((o) => o.price),
        sellOrders: pend.filter((o) => o.action === 'sell').map((o) => o.price),
        createdAt: row.created_at, stoppedAt: row.stopped_at, lastCandleTs: row.last_ts,
        holding: row.holding === 1, // [b514] oprit cu pozitia lasata deschisa pe bursa (cu STOP-ul ei)
        placedOrders: s.exch ? Object.keys(s.exch.orders || {}).length : null,
        protections: s.exch ? (s.exch.triggers || []).map((t) => ({ key: t.key, price: t.price })) : [],
    };
}

function list(uid) {
    const S = _s();
    const rows = S.mine.all(uid);
    const bots = rows.map(summarize);
    const focus = rows[0];
    const fills = focus ? S.fills.all(focus.id) : [];
    let envs = { demo: { ok: true } };
    try { envs = require('./gridReal').availability(uid); } catch (_) { /* */ }
    return { ok: true, bots, fills, focusId: focus ? focus.id : null, envs };
}

function startLoop() {
    if (_timer) return;
    _timer = setInterval(() => { tick().catch((e) => _log('error', 'tick: ' + (e && e.message))); }, TICK_MS);
    if (_timer.unref) _timer.unref();
    _log('info', 'started — DEMO bots every 20s');
    try { require('./gridReal').startLoop(); } catch (err) { _log('error', 'real loop: ' + (err && err.message)); }
}
function stopLoop() { if (_timer) clearInterval(_timer); _timer = null; try { require('./gridReal').stopLoop(); } catch (_) { /* */ } }

module.exports = {
    start, stop, tick, list, summarize, parseParams, startLoop, stopLoop,
    runningFor, atBlockReason, aresBlockReason, haltAll,
    TICK_MS, _resetForTest: () => { _lastStart.clear(); _ticking = false; _st = null; },
};
