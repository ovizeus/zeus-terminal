'use strict';
// ════════════════════════════════════════════════════════════════════════════
// [b508] ZEUS GRID — rutele simulatorului. NU pune niciun ordin: doar istoric + motorul.
//   POST /api/grid/simulate  { symbol, days, lower, upper, grids, spacing, direction, investment, leverage, stopLoss?, takeProfit? }
//   GET  /api/grid/suggest?symbol=BTCUSDT&days=7   → interval + trepte sugerate din istoric
// Istoricul vine prin proxy-ul chartului (cache comun, poarta cu greutate la Binance); capatul e pe ORA
// INTREAGA, ca ferestrele sa fie identice intre utilizatori si sa le serveasca cache-ul de 1 h.
// Cel mult 3 cereri de 1000 de lumanari pe simulare; un cont, o simulare la 3 s.
// Viewerii BETA nu au acces (viewerGate: '/api/grid' → 'grid').
// ════════════════════════════════════════════════════════════════════════════
const express = require('express');
const router = express.Router();
const engine = require('../services/grid/gridEngine');
const proxy = require('./marketProxy');

const INTERVAL_MS = { '5m': 300000, '15m': 900000, '1h': 3600000 };
const PAGE = 1000;
const HOUR = 3600000, DAY = 86400000;
const MAX_DAYS = 90;
const THROTTLE_MS = 3000;
const MAX_POINTS = 240;
// comisioanele standard Binance USDT-M (fara reduceri): maker 0,02 %, taker 0,05 %
const MAKER_FEE = 0.0002, TAKER_FEE = 0.0005;
const SYMBOL_RE = /^[A-Z0-9]{2,20}USDT$/;

const _lastSim = new Map();
const _lastSuggest = new Map();

function historyPlan(days) {
    const interval = days <= 7 ? '5m' : days <= 30 ? '15m' : '1h';
    const need = Math.ceil((days * DAY) / INTERVAL_MS[interval]);
    return { interval, need, pages: Math.ceil(need / PAGE) };
}

async function loadHistory(symbol, days, now = Date.now()) {
    const plan = historyPlan(days);
    const end = Math.floor(now / HOUR) * HOUR - 1;
    const from = end + 1 - days * DAY;
    const byTime = new Map();
    let endTime = end;
    for (let i = 0; i < plan.pages; i++) {
        const page = await proxy.fetchKlines(symbol, plan.interval, PAGE, endTime);
        if (!Array.isArray(page) || page.length === 0) break;
        for (const c of page) byTime.set(+c[0], c);
        const first = +page[0][0];
        if (first <= from) break;
        endTime = first - 1;
    }
    return [...byTime.values()].filter((c) => +c[0] >= from && +c[0] <= end).sort((a, b) => a[0] - b[0]);
}

function _thin(arr) {
    if (arr.length <= MAX_POINTS) return arr;
    const out = [];
    const step = (arr.length - 1) / (MAX_POINTS - 1);
    for (let i = 0; i < MAX_POINTS; i++) out.push(arr[Math.round(i * step)]);
    return out;
}

function _num(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
}

function _params(b) {
    return {
        lower: _num(b.lower), upper: _num(b.upper), grids: _num(b.grids),
        spacing: b.spacing === 'geometric' ? 'geometric' : 'arithmetic',
        direction: ['neutral', 'long', 'short'].includes(b.direction) ? b.direction : 'neutral',
        investment: _num(b.investment), leverage: _num(b.leverage) ?? 1,
        stopLoss: _num(b.stopLoss), takeProfit: _num(b.takeProfit),
        makerFee: MAKER_FEE, takerFee: TAKER_FEE,
    };
}

function _checkSymbolDays(b) {
    const symbol = String(b.symbol || '').toUpperCase();
    if (!SYMBOL_RE.test(symbol)) return { error: 'Pick a USDT futures symbol' };
    const days = _num(b.days);
    if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) return { error: 'History must be between 1 and ' + MAX_DAYS + ' days' };
    return { symbol, days };
}

async function runSimulation(uid, body, now = Date.now()) {
    const b = body || {};
    const sd = _checkSymbolDays(b);
    if (sd.error) return { ok: false, status: 400, error: sd.error };
    const p = _params(b);
    if ([p.stopLoss, p.takeProfit].some((x) => Number.isNaN(x))) return { ok: false, status: 400, error: 'Enter a valid stop-loss / take-profit' };
    const v = engine.validate(p);
    if (!v.ok) return { ok: false, status: 400, error: v.error };
    const last = _lastSim.get(uid) || 0;
    if (now - last < THROTTLE_MS) return { ok: false, status: 429, error: 'One simulation every 3 seconds' };
    _lastSim.set(uid, now);

    const kl = await loadHistory(sd.symbol, sd.days, now);
    if (kl.length < 20) return { ok: false, status: 502, error: 'Not enough price history for ' + sd.symbol };
    const r = engine.simulate(p, kl);
    if (!r.ok) return { ok: false, status: 400, error: r.error };
    const liq = engine.estimateLiquidation(p, r.startPrice);
    const spanDays = (kl[kl.length - 1][0] - kl[0][0] + INTERVAL_MS[historyPlan(sd.days).interval]) / DAY;
    return {
        ok: true, symbol: sd.symbol, days: sd.days, interval: historyPlan(sd.days).interval, candles: kl.length,
        from: kl[0][0], to: kl[kl.length - 1][0],
        fees: r.fees, gridProfit: r.gridProfit, closePnl: r.closePnl, unrealized: r.unrealized, netPnl: r.netPnl, netPct: r.netPct,
        aprPct: spanDays > 0 ? (r.netPct / spanDays) * 365 : 0,
        cycles: r.cycles, buys: r.buys, sells: r.sells, position: r.position,
        stopped: r.stopped, liquidatedAt: r.liquidatedAt,
        inRangePct: r.inRangePct, maxDrawdownPct: r.maxDrawdownPct,
        minStepPct: r.minStepPct, netStepPct: r.minStepPct - 2 * MAKER_FEE * 100,
        startPrice: r.startPrice, endPrice: r.endPrice, levels: r.levels, qtyPerGrid: r.qtyPerGrid,
        liquidation: liq, makerFee: MAKER_FEE, takerFee: TAKER_FEE,
        equity: _thin(r.equity),
        price: _thin(kl.map((c) => [+c[0], +c[4], +c[2], +c[3]])),
    };
}

async function runSuggest(uid, q, now = Date.now()) {
    const sd = _checkSymbolDays({ symbol: q.symbol, days: q.days ?? 7 });
    if (sd.error) return { ok: false, status: 400, error: sd.error };
    const last = _lastSuggest.get(uid) || 0;
    if (now - last < THROTTLE_MS) return { ok: false, status: 429, error: 'Please wait a moment' };
    _lastSuggest.set(uid, now);
    const kl = await loadHistory(sd.symbol, sd.days, now);
    const s = engine.suggest(kl, { makerFee: MAKER_FEE });
    if (!s) return { ok: false, status: 502, error: 'Not enough price history for ' + sd.symbol };
    return { ok: true, symbol: sd.symbol, days: sd.days, lastPrice: +kl[kl.length - 1][4], ...s };
}

function _auth(req, res, next) {
    if (!req.user || !req.user.id) return res.status(401).json({ ok: false, error: 'Authentication required' });
    next();
}

router.post('/simulate', _auth, async (req, res) => {
    try {
        const r = await runSimulation(req.user.id, req.body);
        res.status(r.ok ? 200 : r.status || 400).json(r);
    } catch (err) {
        try { require('../services/logger').warn('GRID', 'simulate failed: ' + (err && err.message)); } catch (_) { /* */ }
        res.status(502).json({ ok: false, error: 'Price history is unavailable right now — try again in a minute' });
    }
});

router.get('/suggest', _auth, async (req, res) => {
    try {
        const r = await runSuggest(req.user.id, req.query);
        res.status(r.ok ? 200 : r.status || 400).json(r);
    } catch (err) {
        res.status(502).json({ ok: false, error: 'Price history is unavailable right now — try again in a minute' });
    }
});

// ── [b510] botul pe DEMO (pe server) ──────────────────────────────────────
//   GET  /api/grid/bots               → botii mei (pornit primul) + ultimele umpleri
//   POST /api/grid/bots/start         { env:'demo', symbol, lower, upper, grids, ... }
//   POST /api/grid/bots/:id/stop      { mode: 'cancel' | 'close' }
const gridBot = require('../services/grid/gridBot');
router.get('/bots', _auth, (req, res) => {
    try { res.json(gridBot.list(req.user.id)); }
    catch (err) { res.status(500).json({ ok: false, error: 'Could not load your grid bots' }); }
});
router.post('/bots/start', _auth, async (req, res) => {
    try {
        const r = await gridBot.start(req.user.id, req.body);
        res.status(r.ok ? 200 : r.status || 400).json(r);
    } catch (err) {
        try { require('../services/logger').warn('GRID', 'start failed: ' + (err && err.message)); } catch (_) { /* */ }
        res.status(502).json({ ok: false, error: 'Could not start the bot — try again in a minute' });
    }
});
router.post('/bots/:id/stop', _auth, async (req, res) => {
    try {
        const mode = req.body && req.body.mode === 'close' ? 'close' : 'cancel';
        const r = await gridBot.stop(req.user.id, req.params.id, mode);
        res.status(r.ok ? 200 : r.status || 400).json(r);
    } catch (err) {
        res.status(502).json({ ok: false, error: 'Could not stop the bot — try again' });
    }
});

module.exports = router;
module.exports.historyPlan = historyPlan;
module.exports.loadHistory = loadHistory;
module.exports.runSimulation = runSimulation;
module.exports.runSuggest = runSuggest;
module.exports.INTERVAL_MS = INTERVAL_MS;
module.exports._resetForTest = () => { _lastSim.clear(); _lastSuggest.clear(); };
