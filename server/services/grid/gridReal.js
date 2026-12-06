'use strict';
// ════════════════════════════════════════════════════════════════════════════
// [b514] ZEUS GRID pe BURSA — TESTNET si LIVE (Binance USDⓈ-M, One-way, Cross).
//
// Acelasi motor ca simulatorul si botul DEMO (gridEngine): starea lui spune ce ordin
// asteapta pe fiecare grila; aici ordinele chiar se pun pe Binance.
//   start: verificari (cheie, pozitie/ordine existente, USDT, minimul Binance) → Cross + levier
//          → pozitia initiala la piata → STOP-uri pe bursa (closePosition, MARK_PRICE)
//          → ordine LIMIT pe trepte (cate MAX_PLACE pe trecere; restul la tick).
//   tick (10 s): ordinele lipsa din openOrders se intreaba una cate una: FILLED → motorul
//          primeste umplerea la pretul REAL → se pune ordinul opus; anulate de altcineva → se repun.
//          Pozitia de pe bursa a ajuns la 0 desi motorul are pozitie (STOP declansat, lichidare,
//          inchisa de mana) — confirmat pe 2 treceri → botul se opreste si curata.
//   stop:  'close' → anuleaza + inchide la piata reduceOnly + scoate STOP-urile;
//          'cancel' → anuleaza ordinele, pozitia RAMANE cu STOP-urile ei (holding=1).
// Cat timp un bot ruleaza sau „tine" pozitia, ownsSymbol() spune reconcilierii AT, driftChecker-ului
// si recoveryBoot-ului ca pozitia e a grid-ului — n-o adopta, n-o inchid, nu opresc contul pentru ea.
// LIVE: intrerupatorul protejat GRID_LIVE_ENABLED (doar procedura operatorului) + STOP obligatoriu.
// ════════════════════════════════════════════════════════════════════════════
const engine = require('./gridEngine');
const { db } = require('../database');

const REAL_ENVS = new Set(['testnet', 'live']);
const TICK_MS = 10000;
const MAX_PLACE = 40;            // ordine noi pe o trecere (rafala mica — istoria cu 418)
const MAX_REAL_RUNNING = 50;     // plafon pe tot serverul
const GONE_CONFIRM = 2;          // treceri la rand cu pozitia 0 pe bursa inainte de oprire
const MIN_TRIGGER_GAP = 0.002;   // STOP-ul la cel putin 0,2 % de pret (altfel Binance il declanseaza pe loc)

let ex = require('./gridBinance');
let _liveOverride = null;
let _timer = null;
let _ticking = false;
const _busy = new Set();
const _inflight = new Set();
const _keyWarned = new Map();

function _log(level, msg) { try { require('../logger')[level]('GRID', msg); } catch (_) { /* */ } }
const _envName = (e) => (e === 'testnet' ? 'TESTNET' : e === 'live' ? 'LIVE' : 'DEMO');

let _st = null;
function _s() {
    if (_st) return _st;
    _st = {
        insert: db.prepare('INSERT INTO grid_bots (user_id, env, symbol, status, params_json, state_json, start_price, last_ts, last_price, created_at, updated_at)'
            + " VALUES (?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?)"),
        byId: db.prepare('SELECT * FROM grid_bots WHERE id = ?'),
        save: db.prepare('UPDATE grid_bots SET state_json = ?, last_ts = ?, last_price = ?, updated_at = ? WHERE id = ?'),
        stop: db.prepare("UPDATE grid_bots SET status = 'stopped', stop_reason = ?, state_json = ?, last_price = ?, holding = ?, stopped_at = ?, updated_at = ? WHERE id = ?"),
        release: db.prepare('UPDATE grid_bots SET holding = 0, state_json = ?, updated_at = ? WHERE id = ?'),
        fill: db.prepare('INSERT INTO grid_fills (bot_id, user_id, ts, kind, grid, action, price, qty, pnl, fee) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
        active: db.prepare("SELECT * FROM grid_bots WHERE env IN ('testnet','live') AND (status = 'running' OR holding = 1) ORDER BY id"),
        runningOf: db.prepare("SELECT * FROM grid_bots WHERE user_id = ? AND env IN ('testnet','live') AND status = 'running'"),
        countRunning: db.prepare("SELECT COUNT(*) AS n FROM grid_bots WHERE env IN ('testnet','live') AND status = 'running'"),
        owns: db.prepare("SELECT 1 FROM grid_bots WHERE user_id = ? AND symbol = ? AND env IN ('testnet','live') AND (status = 'running' OR holding = 1) LIMIT 1"),
        symbolBusy: db.prepare("SELECT env FROM grid_bots WHERE user_id = ? AND symbol = ? AND env IN ('testnet','live') AND (status = 'running' OR holding = 1) LIMIT 1"),
    };
    return _st;
}

function liveEnabled() {
    if (_liveOverride !== null) return _liveOverride;
    try { return require('../../migrationFlags').GRID_LIVE_ENABLED === true; } catch (_) { return false; }
}

/** Pozitia de pe bursa pe `symbol` e a grid-ului? (botul ruleaza sau „tine" pozitia dupa Stop → keep) */
function ownsSymbol(uid, symbol) {
    if (!uid || !symbol) return false;
    try { return !!_s().owns.get(uid, String(symbol).toUpperCase()); } catch (_) { return false; }
}

/** Ce medii reale sunt deschise pentru cont, cu motivul cand nu. */
function availability(uid) {
    const c = ex.credsFor(uid);
    const out = { demo: { ok: true } };
    const why = (env) => {
        if (env === 'live' && !liveEnabled()) return 'Zeus Grid on LIVE is not switched on yet. It opens after the grid is proven on TESTNET.';
        if (!c) return env === 'testnet'
            ? 'Connect a Binance TESTNET API key in Settings → Exchange to run Zeus Grid on TESTNET (keys from testnet.binancefuture.com).'
            : 'Connect your Binance API key in Settings → Exchange to run Zeus Grid on LIVE.';
        if (c.exchange !== 'binance') return 'Zeus Grid trades on Binance only for now — make Binance your active exchange in Settings → Exchange.';
        if (c.mode !== env) return env === 'testnet'
            ? 'Your connected Binance key is LIVE. TESTNET needs a Binance TESTNET key (testnet.binancefuture.com).'
            : 'Your connected Binance key is TESTNET. LIVE needs your real Binance key.';
        return null;
    };
    for (const env of ['testnet', 'live']) { const r = why(env); out[env] = r ? { ok: false, reason: r } : { ok: true }; }
    return out;
}

// ── numere pe regulile bursei ────────────────────────────────────────────────
function _dec(step) { const s = String(step); const i = s.indexOf('.'); return i < 0 ? 0 : s.replace(/0+$/, '').length - i - 1; }
function _floorStep(x, step) { return +(Math.floor(x / step + 1e-9) * step).toFixed(_dec(step)); }
function _roundTick(x, tick) { return +(Math.round(x / tick) * tick).toFixed(_dec(tick)); }
const _fmt = (x) => Number(x).toFixed(2);

/**
 * Ordinele de protectie de pe bursa pentru SL/TP: fiecare inchide TOATA pozitia cand pretul ajunge acolo.
 * Partea pozitiei la acel pret: long → long; short → short; neutral → long sub start, short deasupra.
 */
function protections(p, start) {
    const out = [];
    for (const [key, X] of [['stopLoss', p.stopLoss], ['takeProfit', p.takeProfit]]) {
        if (X == null) continue;
        const falling = X < start;
        const posLong = p.direction === 'long' ? true : p.direction === 'short' ? false : falling;
        const side = posLong ? 'SELL' : 'BUY';
        const adverse = posLong ? falling : !falling; // pretul merge impotriva pozitiei → STOP_MARKET
        out.push({ key, price: X, side, type: adverse ? 'STOP_MARKET' : 'TAKE_PROFIT_MARKET', adverse });
    }
    return out;
}

function _protectionError(env, p, start, prots) {
    for (const t of prots) {
        if (Math.abs(t.price - start) / start < MIN_TRIGGER_GAP) {
            return `The ${t.key === 'stopLoss' ? 'stop-loss' : 'take-profit'} is too close to the current price (${_fmt(start)}) — Binance would trigger it at once. Move it further away.`;
        }
    }
    if (env !== 'live') return null;
    const below = prots.some((t) => t.adverse && t.price < start);
    const above = prots.some((t) => t.adverse && t.price > start);
    if (p.direction === 'long' && !below) return 'On LIVE a long grid needs a stop-loss below the current price, so a crash cannot liquidate the position. Set Stop-loss under the range.';
    if (p.direction === 'short' && !above) return 'On LIVE a short grid needs a stop-loss above the current price. Set Stop-loss over the range.';
    if (p.direction === 'neutral' && !(below && above)) return 'On LIVE a neutral grid needs protection on both sides: put one stop below the range and the other above it (Stop-loss and Take-profit fields) — both close the position on Binance.';
    return null;
}

/** Treptele rotunjite la pasul de pret al bursei; grilele isi iau marginile din ele. */
function _applyTicks(state, tick) {
    const lv = state.levels.map((x) => _roundTick(x, tick));
    for (let i = 1; i < lv.length; i++) if (!(lv[i] > lv[i - 1])) return false;
    state.levels = lv;
    for (const g of state.grids) { g.lo = lv[g.i]; g.hi = lv[g.i + 1]; }
    return true;
}

const _cid = (botId, tag, state) => `zg_${botId}_${tag}_${++state.exch.seq}`.slice(0, 36);

function _fail(status, error, code) { return { ok: false, status, error, ...(code ? { code } : {}) }; }

async function _withBot(id, fn) {
    if (_busy.has(id)) return { busy: true };
    _busy.add(id);
    const pr = (async () => { try { return await fn(); } finally { _busy.delete(id); } })();
    _inflight.add(pr);
    try { return await pr; } finally { _inflight.delete(pr); }
}

// ── START ────────────────────────────────────────────────────────────────────
async function start(uid, env, symbol, p, price, now = Date.now()) {
    if (!REAL_ENVS.has(env)) return _fail(400, 'Unknown environment');
    if (env === 'live' && !liveEnabled()) return _fail(423, 'Zeus Grid on LIVE is not switched on yet. It opens after the grid is proven on TESTNET.', 'LIVE_OFF');
    const av = availability(uid)[env];
    if (!av.ok) return _fail(400, av.reason, 'NO_KEY');
    const c = ex.credsFor(uid);
    const S = _s();
    const busy = S.symbolBusy.get(uid, symbol);
    if (busy) return _fail(409, `Zeus Grid already holds ${symbol} on ${_envName(busy.env)} — stop it (and close its position) first.`);
    if (S.countRunning.get().n >= MAX_REAL_RUNNING) return _fail(503, 'Zeus Grid is at capacity right now — try again later');

    const prots = protections(p, price);
    const pe = _protectionError(env, p, price, prots);
    if (pe) return _fail(400, pe);

    const f = ex.filters(symbol);
    if (!f) return _fail(503, `No Binance trading rules for ${symbol} yet — try again in a minute.`);
    const state = engine.init(p, price);
    if (!_applyTicks(state, f.tick)) return _fail(400, `The range is too narrow for ${symbol}'s price step — use a wider range or fewer grids.`);
    state.qty = _floorStep(state.qty, f.step);
    const minOrder = state.qty * state.levels[0];
    if (!(state.qty > 0) || minOrder < f.minNotional) {
        const maxGrids = Math.max(1, Math.floor((p.investment * p.leverage * state.levels[0]) / (f.minNotional * 1.02 * price)));
        return _fail(400, `Each grid order would be ${_fmt(Math.max(0, minOrder))} USDT — Binance needs at least ${_fmt(f.minNotional)} USDT per order on ${symbol}. Use at most ${maxGrids} grids, or a bigger investment / leverage.`);
    }

    // ce e deja pe bursa: grid-ul are nevoie de moneda doar pentru el
    let avail, pos, oo;
    try {
        [avail, pos, oo] = [await ex.balance(c), await ex.position(c, symbol), await ex.openOrders(c, symbol)];
    } catch (err) {
        return _fail(502, `Binance did not answer (${err && err.message}) — nothing was placed. Try again.`);
    }
    if (Math.abs(pos.amt) > 0) return _fail(409, `You already have a position on ${symbol} on Binance ${_envName(env)}. Close it first — a grid needs the symbol to itself.`);
    if (oo.length > 0) return _fail(409, `You have open orders on ${symbol} on Binance ${_envName(env)}. Cancel them first — a grid needs the symbol to itself.`);
    if (avail < p.investment) return _fail(400, `Not enough USDT on Binance ${_envName(env)}: ${_fmt(avail)} available, the grid needs ${_fmt(p.investment)}.`);

    try { await ex.prepare(uid, c, symbol, p.leverage); } catch (err) {
        return _fail(502, `Binance refused the margin/leverage setup for ${symbol} (${err && err.message}) — nothing was placed.`);
    }

    state.exch = { orders: {}, triggers: [], seq: 0, gone: 0, env };
    const info = S.insert.run(uid, env, symbol, JSON.stringify(p), JSON.stringify(state), price, now, price, now, now);
    const id = Number(info.lastInsertRowid);
    _log('info', `start REAL uid=${uid} env=${env} bot=${id} ${symbol} ${p.direction} ${p.lower}-${p.upper} x${p.grids} qty=${state.qty} @${price}`);

    const r = await _withBot(id, async () => {
        const row = S.byId.get(id);
        // 1) pozitia initiala (grilele deschise la start)
        const net = engine.position(state);
        if (Math.abs(net) > 0) {
            const q = _floorStep(Math.abs(net), f.step);
            try {
                const m = await ex.market(c, { symbol, side: net > 0 ? 'BUY' : 'SELL', qty: q.toFixed(_dec(f.step)), reduceOnly: false, cid: _cid(id, 'init', state) });
                const px = m.avgPrice > 0 ? m.avgPrice : price;
                for (const g of state.grids) if (g.open) g.entry = px;
                S.fill.run(id, uid, now, 'open', null, net > 0 ? 'buy' : 'sell', px, q, 0, (p.takerFee || 0) * px * q);
            } catch (err) {
                _stopRow(row, state, 'start_failed', price, 0, now);
                return _fail(502, `Binance refused the opening trade (${err && err.message}) — the grid was not started.`);
            }
        }
        // 2) protectia pe bursa
        for (const t of prots) {
            try {
                const a = await ex.trigger(c, { symbol, side: t.side, type: t.type, price: _roundTick(t.price, f.tick), cid: _cid(id, t.key === 'stopLoss' ? 'sl' : 'tp', state) });
                state.exch.triggers.push({ id: a.algoId, key: t.key, price: t.price });
            } catch (err) {
                await _unwind(c, symbol, state, f, id, uid, now);
                _stopRow(row, state, 'start_failed', price, 0, now);
                return _fail(502, `Binance refused the ${t.key === 'stopLoss' ? 'stop-loss' : 'take-profit'} order (${err && err.message}) — the grid was not started and the opening trade was closed.`);
            }
        }
        // 3) primele ordine pe trepte (restul la urmatoarele treceri)
        await _placeMissing(row, state, c, f);
        S.save.run(JSON.stringify(state), now, price, now, id);
        return { ok: true };
    });
    if (!r.ok) return r;
    return { ok: true, id };
}

/** Anuleaza tot si inchide pozitia (pornire esuata la jumatate). */
async function _unwind(c, symbol, state, f, id, uid, now) {
    try { await ex.cancelAll(c, symbol); } catch (_) { /* */ }
    for (const t of state.exch.triggers) await ex.cancelAlgo(c, symbol, t.id);
    state.exch.triggers = [];
    try {
        const pos = await ex.position(c, symbol);
        if (Math.abs(pos.amt) > 0) {
            const q = _floorStep(Math.abs(pos.amt), f.step);
            const m = await ex.market(c, { symbol, side: pos.amt > 0 ? 'SELL' : 'BUY', qty: q.toFixed(_dec(f.step)), reduceOnly: true, cid: _cid(id, 'undo', state) });
            S_fillSafe(id, uid, now, 'manual_close', pos.amt > 0 ? 'sell' : 'buy', m.avgPrice, q);
        }
    } catch (err) { _log('error', `unwind bot ${id}: ${err && err.message}`); }
    for (const g of state.grids) { g.open = false; g.entry = null; }
}
function S_fillSafe(id, uid, ts, kind, action, price, qty) {
    try { _s().fill.run(id, uid, ts, kind, null, action, price, qty, null, null); } catch (_) { /* */ }
}

function _stopRow(row, state, reason, price, holding, now) {
    state.stopped = reason;
    _s().stop.run(reason, JSON.stringify(state), price, holding ? 1 : 0, now, now, row.id);
}

/** Pune pe bursa ordinele pe care motorul le asteapta si care lipsesc (cel mult MAX_PLACE). */
async function _placeMissing(row, state, c, f) {
    let placed = 0, errors = 0;
    for (const o of engine.pendingOrders(state)) {
        const have = state.exch.orders[o.grid];
        if (have && have.action === o.action) continue;
        if (placed >= MAX_PLACE || errors >= 3) break;
        const g = state.grids[o.grid];
        const opening = (g.side === 'L' && o.action === 'buy') || (g.side === 'S' && o.action === 'sell');
        const cid = _cid(row.id, o.grid, state);
        try {
            const r = await ex.limit(c, { symbol: row.symbol, side: o.action === 'buy' ? 'BUY' : 'SELL', qty: state.qty.toFixed(_dec(f.step)), price: _roundTick(o.price, f.tick), reduceOnly: !opening, cid });
            state.exch.orders[o.grid] = { id: String(r.orderId), cid, action: o.action, price: o.price };
            placed++;
        } catch (err) {
            errors++;
            _log('warn', `bot ${row.id} place ${o.action}@${o.price} grid ${o.grid}: ${err && err.message}`);
        }
    }
    return placed;
}

// ── TICK ─────────────────────────────────────────────────────────────────────
async function _tickRunning(row, now) {
    const S = _s();
    const c = ex.credsFor(row.user_id);
    if (!c || c.exchange !== 'binance' || c.mode !== row.env) {
        // o data la 10 minute, nu la fiecare trecere
        if (now - (_keyWarned.get(row.id) || 0) > 600000) {
            _keyWarned.set(row.id, now);
            _log('warn', `bot ${row.id} uid=${row.user_id}: the ${_envName(row.env)} Binance key is not connected — cannot manage the grid`);
        }
        return;
    }
    const f = ex.filters(row.symbol);
    if (!f) return;
    const state = JSON.parse(row.state_json);
    // ordinea conteaza: intai ordinele, apoi pozitia (o umplere intre cele doua nu se pierde)
    const open = await ex.openOrders(c, row.symbol);
    const openIds = new Set(open.map((o) => String(o.orderId)));
    const pos = await ex.position(c, row.symbol);

    // ordinele NOASTRE de pe bursa pe care starea nu le stie (cadere intre trimitere si salvare):
    // cid = zg_<bot>_<grila>_<nr>. Le adoptam; daca grila are deja altul, cel in plus se anuleaza.
    const pre = `zg_${row.id}_`;
    for (const o of open) {
        const cid = String(o.clientOrderId || '');
        if (!cid.startsWith(pre)) continue;
        const gk = Number(cid.slice(pre.length).split('_')[0]);
        if (!Number.isInteger(gk)) continue;
        const known = Object.values(state.exch.orders).some((t) => t.id === String(o.orderId));
        if (known) continue;
        const want = engine.pendingOrders(state).find((x) => x.grid === gk);
        if (!state.exch.orders[gk] && want) {
            state.exch.orders[gk] = { id: String(o.orderId), cid, action: want.action, price: want.price };
            _log('warn', `bot ${row.id}: adopted untracked order ${cid}`);
        } else {
            try { await ex.cancelOrder(c, row.symbol, o.orderId); } catch (_) { /* */ }
            _log('warn', `bot ${row.id}: cancelled duplicate order ${cid}`);
        }
    }

    const filled = [];
    for (const [gk, o] of Object.entries(state.exch.orders)) {
        if (openIds.has(o.id)) continue;
        const q = await ex.query(c, row.symbol, o.id);
        if (!q) continue; // fara raspuns: nu presupunem nimic
        if (q.status === 'FILLED') filled.push({ grid: Number(gk), o, q });
        else if (['CANCELED', 'EXPIRED', 'REJECTED', 'EXPIRED_IN_MATCH'].includes(q.status)) delete state.exch.orders[gk];
    }
    filled.sort((a, b) => (a.q.updateTime || 0) - (b.q.updateTime || 0));
    let last = row.last_price;
    for (const x of filled) {
        delete state.exch.orders[x.grid];
        const px = Number(x.q.avgPrice) > 0 ? Number(x.q.avgPrice) : x.o.price;
        const g = state.grids[x.grid];
        if (!g) continue;
        const r = engine.fill(state, x.grid, x.o.action, px);
        S.fill.run(row.id, row.user_id, now, 'fill', x.grid, x.o.action, px, state.qty, r.pnl, r.fee);
        last = px;
    }

    // pozitia a disparut de pe bursa (STOP declansat, lichidare, inchisa de mana)
    const half = f.step / 2;
    if (Math.abs(pos.amt) < half && Math.abs(engine.position(state)) >= half) {
        state.exch.gone = (state.exch.gone || 0) + 1;
        if (state.exch.gone >= GONE_CONFIRM) {
            try { await ex.cancelAll(c, row.symbol); } catch (_) { /* */ }
            for (const t of state.exch.triggers) await ex.cancelAlgo(c, row.symbol, t.id);
            state.exch.orders = {};
            const mark = _mark(row.symbol, last);
            const cl = engine.closeAll(state, mark, 'closed_on_exchange');
            S.fill.run(row.id, row.user_id, now, 'closed_on_exchange', null, cl.qty > 0 ? 'sell' : 'buy', mark, Math.abs(cl.qty), cl.pnl, cl.fee);
            _stopRow(row, state, 'closed_on_exchange', mark, 0, now);
            _log('warn', `bot ${row.id} uid=${row.user_id} ${row.symbol}: position closed on the exchange — grid stopped`);
            _notify(row, 'closed_on_exchange');
            require('./gridNotify').stopped(row, 'closed_on_exchange', mark, now);
            return;
        }
    } else {
        state.exch.gone = 0;
    }

    // [b515] iesirea din interval / revenirea → telefon
    require('./gridNotify').range(row, state, JSON.parse(row.params_json), _mark(row.symbol, last), now);
    await _placeMissing(row, state, c, f);
    S.save.run(JSON.stringify(state), now, last, now, row.id);
}

/** Bot oprit care „tine" pozitia: cand pozitia de pe bursa ajunge la 0, scoate STOP-urile si elibereaza moneda. */
async function _tickHolding(row, now) {
    const c = ex.credsFor(row.user_id);
    if (!c || c.exchange !== 'binance' || c.mode !== row.env) return;
    const f = ex.filters(row.symbol) || { step: 1e-9 };
    const pos = await ex.position(c, row.symbol);
    if (Math.abs(pos.amt) >= f.step / 2) return;
    const state = JSON.parse(row.state_json);
    for (const t of (state.exch && state.exch.triggers) || []) await ex.cancelAlgo(c, row.symbol, t.id);
    if (state.exch) state.exch.triggers = [];
    _s().release.run(JSON.stringify(state), now, row.id);
    _log('info', `bot ${row.id} uid=${row.user_id} ${row.symbol}: kept position is closed — grid released the symbol`);
}

function _mark(symbol, fallback) {
    try {
        const t = require('../marketCache').get('ticker', 'binance:' + symbol);
        const p = Number(t && t.price);
        if (Number.isFinite(p) && p > 0) return p;
    } catch (_) { /* */ }
    return fallback;
}

function _notify(row, reason) {
    try {
        const telegram = require('../telegram');
        const txt = reason === 'closed_on_exchange'
            ? `Zeus Grid ${row.symbol} (${_envName(row.env)}): the position was closed on Binance (stop, take-profit, liquidation or by hand). The grid stopped and cancelled its orders.`
            : `Zeus Grid ${row.symbol} (${_envName(row.env)}) stopped: ${reason}.`;
        if (telegram && typeof telegram.sendToUser === 'function') telegram.sendToUser(row.user_id, txt);
    } catch (_) { /* */ }
}

async function tick(now = Date.now()) {
    if (_ticking) return;
    _ticking = true;
    try {
        for (const row of _s().active.all()) {
            await _withBot(row.id, async () => {
                const fresh = _s().byId.get(row.id);
                if (!fresh) return;
                try {
                    if (fresh.status === 'running') await _tickRunning(fresh, now);
                    else if (fresh.holding === 1) await _tickHolding(fresh, now);
                } catch (err) { _log('warn', `tick bot ${row.id}: ${err && err.message}`); }
            });
        }
    } finally { _ticking = false; }
}

// ── STOP ─────────────────────────────────────────────────────────────────────
async function stop(uid, row, mode, reason, now = Date.now()) {
    const c = ex.credsFor(uid);
    if (!c || c.exchange !== 'binance' || c.mode !== row.env) {
        return _fail(409, `Your ${_envName(row.env)} Binance key is not connected, so the grid's orders cannot be cancelled from here. Reconnect the key (Settings → Exchange), or cancel the ${row.symbol} orders on Binance.`);
    }
    const r = await _withBot(row.id, async () => {
        const S = _s();
        const fresh = S.byId.get(row.id);
        if (!fresh || fresh.status !== 'running') return { ok: true };
        const state = JSON.parse(fresh.state_json);
        const f = ex.filters(row.symbol) || { step: 0.001, tick: 0.01 };
        // intai pozitia: fara ea nu stim ce inchidem → nu atingem nimic (o oprire pe jumatate ar lasa
        // pozitia fara STOP sau botul „oprit" cu ordine vii)
        let pos;
        try { pos = await ex.position(c, row.symbol); } catch (err) {
            return _fail(502, `Binance did not answer (${err && err.message}) — nothing was changed and the grid keeps running. Try again.`);
        }
        try { await ex.cancelAll(c, row.symbol); } catch (err) {
            return _fail(502, `Binance did not cancel the orders (${err && err.message}) — the grid keeps running. Try again.`);
        }
        state.exch.orders = {};
        let price = _mark(row.symbol, fresh.last_price);
        if (mode === 'close') {
            if (Math.abs(pos.amt) >= f.step / 2) {
                const q = _floorStep(Math.abs(pos.amt), f.step);
                try {
                    const m = await ex.market(c, { symbol: row.symbol, side: pos.amt > 0 ? 'SELL' : 'BUY', qty: q.toFixed(_dec(f.step)), reduceOnly: true, cid: _cid(row.id, 'close', state) });
                    if (m.avgPrice > 0) price = m.avgPrice;
                } catch (err) {
                    _stopRow(fresh, state, reason || 'manual_cancel', price, 1, now);
                    return _fail(502, `Orders cancelled, but Binance refused the closing trade (${err && err.message}). The position stays open with its stop-loss — close it on Binance or try Stop again.`);
                }
            }
            for (const t of state.exch.triggers) await ex.cancelAlgo(c, row.symbol, t.id);
            state.exch.triggers = [];
            const cl = engine.closeAll(state, price, reason || 'manual_close');
            if (cl.qty !== 0) S.fill.run(row.id, uid, now, 'manual_close', null, cl.qty > 0 ? 'sell' : 'buy', price, Math.abs(cl.qty), cl.pnl, cl.fee);
            _stopRow(fresh, state, reason || 'manual_close', price, 0, now);
        } else {
            const holding = Math.abs(pos.amt) >= f.step / 2;
            if (!holding) { for (const t of state.exch.triggers) await ex.cancelAlgo(c, row.symbol, t.id); state.exch.triggers = []; }
            _stopRow(fresh, state, reason || 'manual_cancel', price, holding ? 1 : 0, now);
        }
        _log('info', `stop REAL bot ${row.id} uid=${uid} ${row.symbol} ${mode} (${reason || mode})`);
        if (reason) require('./gridNotify').stopped(fresh, reason, price, now); // kill switch etc. (nu oprirea din panou)
        return { ok: true };
    });
    if (r && r.busy) return _fail(409, 'The grid is busy with Binance right now — try again in a few seconds.');
    return r;
}

/** Kill switch: anuleaza ordinele tuturor botilor reali ai contului; pozitiile raman cu STOP-urile lor. */
function haltAll(uid, reason = 'kill_switch') {
    const rows = _s().runningOf.all(uid);
    for (const row of rows) {
        const pr = (async () => {
            for (let i = 0; i < 5; i++) {
                const r = await stop(uid, row, 'cancel', reason);
                if (r && r.ok) return;
                if (!(r && r.status === 409 && /busy/.test(r.error || ''))) { _log('error', `halt bot ${row.id}: ${r && r.error}`); return; }
                await new Promise((res) => setTimeout(res, 2000));
            }
        })();
        _inflight.add(pr);
        pr.finally(() => _inflight.delete(pr));
    }
    return rows.length;
}

function startLoop() {
    if (_timer) return;
    _timer = setInterval(() => { tick().catch((e) => _log('error', 'real tick: ' + (e && e.message))); }, TICK_MS);
    if (_timer.unref) _timer.unref();
    _log('info', `started — TESTNET/LIVE bots every ${TICK_MS / 1000}s (LIVE ${liveEnabled() ? 'ON' : 'OFF'})`);
}
function stopLoop() { if (_timer) clearInterval(_timer); _timer = null; }

module.exports = {
    REAL_ENVS, start, tick, stop, haltAll, ownsSymbol, availability, protections, liveEnabled, startLoop, stopLoop,
    _setAdapterForTest: (a) => { ex = a; },
    _setLiveForTest: (v) => { _liveOverride = v; },
    _idle: async () => { while (_inflight.size) await Promise.allSettled([..._inflight]); },
    _resetForTest: () => { ex = require('./gridBinance'); _liveOverride = null; _busy.clear(); _ticking = false; _st = null; },
};
