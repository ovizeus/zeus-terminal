'use strict';
// ════════════════════════════════════════════════════════════════════════════
// [b508] ZEUS GRID — motorul. Functii PURE (fara retea, fara DB, fara ceas).
// Acelasi motor il foloseste simulatorul (acum) si botul pe DEMO/TESTNET/LIVE
// (mai tarziu), ca ce vezi in simulare sa fie exact ce face botul.
//
// Modelul: intervalul [lower, upper] e taiat in `grids` trepte (niveluri L[0..N]).
// Fiecare treapta i (intre L[i] si L[i+1]) are o PARTE fixa:
//   L (long):  plata → cumpara la L[i]   → deschisa → vinde la L[i+1]  (castig = pasul)
//   S (short): plata → vinde la L[i+1]   → deschisa → cumpara la L[i]  (castig = pasul)
// Directia decide partile si ce se deschide la pornire:
//   long    — toate L; treptele de deasupra pretului se cumpara la pornire
//   short   — toate S; treptele de dedesubt se vand (short) la pornire
//   neutral — sub pret L, deasupra S, nimic deschis la pornire; treapta in care sta pretul, nefolosita
// Lumanarile se parcurg ca drum: verde O→L→H→C, rosie O→H→L→C. Oscilatiile din interiorul
// unei lumanari nu se vad → simularea e PRUDENTA (numara mai putine cicluri decat in realitate).
// ════════════════════════════════════════════════════════════════════════════

const MAINT_RATE = 0.005;        // marja de mentinere aproximativa (Binance treapta 1: 0,4–0,5 %)
const MIN_EDGE = 0.0001;         // pe langa comisionul dus-intors, treapta trebuie sa mai lase 0,01 %
const DIRECTIONS = new Set(['neutral', 'long', 'short']);
const SPACINGS = new Set(['arithmetic', 'geometric']);

function buildLevels(lower, upper, grids, spacing) {
    const out = [];
    for (let i = 0; i <= grids; i++) {
        if (spacing === 'geometric') out.push(lower * Math.pow(upper / lower, i / grids));
        else out.push(lower + ((upper - lower) * i) / grids);
    }
    out[0] = lower; out[grids] = upper;
    return out;
}

/** Cel mai mic castig pe treapta, in procente din pret, dupa comisioane (dus + intors, maker). */
function minStepPct(p) {
    const L = buildLevels(p.lower, p.upper, p.grids, p.spacing);
    let m = Infinity;
    for (let i = 0; i < p.grids; i++) m = Math.min(m, (L[i + 1] - L[i]) / L[i]);
    return m;
}

function _num(x) { return typeof x === 'number' && Number.isFinite(x); }

function validate(p) {
    if (!p || typeof p !== 'object') return { ok: false, error: 'Missing settings' };
    if (!_num(p.lower) || !_num(p.upper) || p.lower <= 0) return { ok: false, error: 'Enter a valid price range' };
    if (p.upper <= p.lower) return { ok: false, error: 'Upper price must be above lower price' };
    if (!Number.isInteger(p.grids) || p.grids < 2 || p.grids > 100) return { ok: false, error: 'Grids must be between 2 and 100' };
    if (!SPACINGS.has(p.spacing)) return { ok: false, error: 'Spacing must be arithmetic or geometric' };
    if (!DIRECTIONS.has(p.direction)) return { ok: false, error: 'Direction must be neutral, long or short' };
    if (!_num(p.investment) || p.investment <= 0 || p.investment > 1e7) return { ok: false, error: 'Enter a valid investment' };
    if (!_num(p.leverage) || p.leverage < 1 || p.leverage > 20) return { ok: false, error: 'Leverage must be between 1x and 20x' };
    for (const f of ['stopLoss', 'takeProfit']) {
        if (p[f] != null && (!_num(p[f]) || p[f] <= 0)) return { ok: false, error: 'Enter a valid ' + (f === 'stopLoss' ? 'stop-loss' : 'take-profit') };
    }
    const fee = _num(p.makerFee) ? p.makerFee : 0;
    const step = minStepPct(p);
    if (step <= 2 * fee + (fee > 0 ? MIN_EDGE : 0)) {
        return { ok: false, error: 'Grid step is too small: each step must earn more than the round-trip fee (' + (2 * fee * 100).toFixed(3) + '%). Use fewer grids or a wider range.' };
    }
    return { ok: true, minStepPct: step };
}

/** Stare noua a botului (folosita si de simulator, si — mai tarziu — de botul real). */
function init(p, startPrice) {
    const levels = buildLevels(p.lower, p.upper, p.grids, p.spacing);
    const qty = (p.investment * p.leverage) / (p.grids * startPrice);
    const takerFee = _num(p.takerFee) ? p.takerFee : 0;
    const s = { p, levels, qty, grids: [], realized: 0, closePnl: 0, fees: 0, cycles: 0, buys: 0, sells: 0, stopped: null, liquidatedAt: null };
    for (let i = 0; i < p.grids; i++) {
        const lo = levels[i], hi = levels[i + 1];
        let side = null, open = false;
        if (p.direction === 'long') { side = 'L'; open = hi > startPrice; }
        else if (p.direction === 'short') { side = 'S'; open = lo < startPrice; }
        else if (hi <= startPrice) side = 'L';
        else if (lo >= startPrice) side = 'S';
        const g = { i, lo, hi, side, open, entry: open ? startPrice : null };
        if (open) { s.fees += takerFee * startPrice * qty; if (side === 'L') s.buys++; else s.sells++; }
        s.grids.push(g);
    }
    return s;
}

function position(s) {
    let q = 0;
    for (const g of s.grids) if (g.open) q += g.side === 'L' ? s.qty : -s.qty;
    return q;
}
function unrealized(s, mark) {
    let u = 0;
    for (const g of s.grids) if (g.open) u += (g.side === 'L' ? mark - g.entry : g.entry - mark) * s.qty;
    return u;
}
function equity(s, mark) {
    return s.p.investment + s.realized + s.closePnl - s.fees + unrealized(s, mark);
}
function _liquidated(s, mark) {
    const pos = Math.abs(position(s));
    if (pos === 0) return false;
    return equity(s, mark) <= MAINT_RATE * pos * mark;
}

function _closeAll(s, price, reason) {
    const takerFee = _num(s.p.takerFee) ? s.p.takerFee : 0;
    let pnl = 0, fee = 0, qty = 0;
    for (const g of s.grids) {
        if (!g.open) continue;
        const d = (g.side === 'L' ? price - g.entry : g.entry - price) * s.qty;
        pnl += d; fee += takerFee * price * s.qty; qty += g.side === 'L' ? s.qty : -s.qty;
        g.open = false; g.entry = null;
    }
    s.closePnl += pnl; s.fees += fee;
    s.stopped = reason;
    return { pnl, fee, qty };
}
function _liquidate(s, price) {
    for (const g of s.grids) { g.open = false; g.entry = null; }
    // marja e pierduta toata: capitalul ramas = 0
    s.closePnl = -(s.p.investment + s.realized - s.fees);
    s.stopped = 'liquidated';
    s.liquidatedAt = price;
}

/** Ordinele care asteapta acum: [{grid, price, action:'buy'|'sell'}]. Botul real le pune pe bursa. */
function pendingOrders(s) {
    const out = [];
    for (const g of s.grids) {
        if (!g.side) continue;
        if (g.side === 'L') out.push(g.open ? { grid: g.i, price: g.hi, action: 'sell' } : { grid: g.i, price: g.lo, action: 'buy' });
        else out.push(g.open ? { grid: g.i, price: g.lo, action: 'buy' } : { grid: g.i, price: g.hi, action: 'sell' });
    }
    return out;
}

/** Umple un ordin (pretul a atins nivelul). */
function fill(s, gridIdx, action, price) {
    const g = s.grids[gridIdx];
    const makerFee = _num(s.p.makerFee) ? s.p.makerFee : 0;
    s.fees += makerFee * price * s.qty;
    if (action === 'buy') s.buys++; else s.sells++;
    const fee = makerFee * price * s.qty;
    const opening = (g.side === 'L' && action === 'buy') || (g.side === 'S' && action === 'sell');
    if (opening) { g.open = true; g.entry = price; return { pnl: 0, fee }; }
    const pnl = (g.side === 'L' ? price - g.entry : g.entry - price) * s.qty;
    s.realized += pnl;
    s.cycles++;
    g.open = false; g.entry = null;
    return { pnl, fee };
}

/** Pretul merge monoton de la a la b: umple ce atinge, in ordinea atingerii; SL/TP/lichidare. */
// [b510] onEvent (optional): botul de pe server primeste fiecare umplere / inchidere ca s-o scrie in jurnal.
function move(s, a, b, onEvent) {
    if (s.stopped || a === b) return;
    const up = b > a;
    const hit = (lvl) => (up ? lvl > a && lvl <= b : lvl < a && lvl >= b);
    const events = [];
    for (const o of pendingOrders(s)) {
        if ((up && o.action === 'sell') || (!up && o.action === 'buy')) if (hit(o.price)) events.push({ kind: 'fill', ...o });
    }
    if (s.p.stopLoss != null && hit(s.p.stopLoss)) events.push({ kind: 'stop_loss', price: s.p.stopLoss });
    if (s.p.takeProfit != null && hit(s.p.takeProfit)) events.push({ kind: 'take_profit', price: s.p.takeProfit });
    events.sort((x, y) => (up ? x.price - y.price : y.price - x.price) || (x.kind === 'fill' ? -1 : 1));
    for (const e of events) {
        if (_liquidated(s, e.price)) { _liquidate(s, e.price); if (onEvent) onEvent({ kind: 'liquidated', price: e.price }); return; }
        if (e.kind === 'fill') {
            const r = fill(s, e.grid, e.action, e.price);
            if (onEvent) onEvent({ kind: 'fill', grid: e.grid, action: e.action, price: e.price, qty: s.qty, pnl: r.pnl, fee: r.fee });
        } else {
            const r = _closeAll(s, e.price, e.kind);
            if (onEvent) onEvent({ kind: e.kind, price: e.price, qty: r.qty, pnl: r.pnl, fee: r.fee });
            return;
        }
    }
    if (_liquidated(s, b)) { _liquidate(s, b); if (onEvent) onEvent({ kind: 'liquidated', price: b }); }
}

function _path(c) {
    const o = +c[1], h = +c[2], l = +c[3], cl = +c[4];
    return cl >= o ? [o, l, h, cl] : [o, h, l, cl];
}

/**
 * Simulare pe lumanari [[openTime, o, h, l, c], ...]. Porneste la deschiderea primei lumanari.
 */
function simulate(p, klines) {
    const v = validate(p);
    if (!v.ok) return { ok: false, error: v.error };
    if (!Array.isArray(klines) || klines.length === 0) return { ok: false, error: 'No price history' };
    const start = +klines[0][1];
    const s = init(p, start);
    const eq = [];
    let inRange = 0, last = start, peak = -Infinity, maxDd = 0;
    for (const c of klines) {
        for (const pt of _path(c)) { move(s, last, pt); last = pt; }
        const close = +c[4];
        if (close >= p.lower && close <= p.upper) inRange++;
        const e = s.stopped ? equity(s, last) : equity(s, close);
        eq.push([+c[0], e]);
        peak = Math.max(peak, e);
        if (peak > 0) maxDd = Math.max(maxDd, (peak - e) / peak);
    }
    const mark = +klines[klines.length - 1][4];
    const unr = s.stopped ? 0 : unrealized(s, mark);
    const net = s.realized + s.closePnl - s.fees + unr;
    return {
        ok: true,
        startPrice: start, endPrice: mark, levels: s.levels, qtyPerGrid: s.qty,
        cycles: s.cycles, buys: s.buys, sells: s.sells,
        gridProfit: s.realized, closePnl: s.closePnl, fees: s.fees, unrealized: unr, netPnl: net,
        netPct: (net / p.investment) * 100,
        position: s.stopped ? 0 : position(s),
        stopped: s.stopped, liquidatedAt: s.liquidatedAt,
        inRangePct: (inRange / klines.length) * 100,
        maxDrawdownPct: maxDd * 100,
        minStepPct: v.minStepPct * 100,
        equity: eq,
    };
}

/** Pretul la care botul ar fi lichidat daca piata merge drept intr-o directie (fara SL/TP). */
function estimateLiquidation(p, startPrice) {
    const q = { ...p, stopLoss: null, takeProfit: null };
    const liqAt = (x) => {
        const s = init(q, startPrice);
        move(s, startPrice, x);
        return s.stopped === 'liquidated';
    };
    const search = (far) => {
        if (!liqAt(far)) return null;
        let ok = startPrice, bad = far;
        for (let i = 0; i < 50; i++) {
            const mid = (ok + bad) / 2;
            if (liqAt(mid)) bad = mid; else ok = mid;
        }
        return bad;
    };
    return { down: search(startPrice * 0.001), up: search(startPrice * 50) };
}

function _pct(sorted, f) {
    const i = Math.min(sorted.length - 1, Math.max(0, Math.round(f * (sorted.length - 1))));
    return sorted[i];
}
function _round(x) {
    if (!(x > 0)) return x;
    const d = Math.max(0, 4 - Math.floor(Math.log10(x)));
    return +x.toFixed(Math.min(8, d));
}

/** Interval si trepte sugerate din istoric: 5–95 % din inchideri, pas tinta ~0,5 % (minim 4× comisionul). */
function suggest(klines, opts = {}) {
    const closes = (klines || []).map((c) => +c[4]).filter((x) => x > 0);
    if (closes.length < 20) return null;
    const last = closes[closes.length - 1];
    const sorted = closes.slice().sort((a, b) => a - b);
    const lower = _round(Math.min(_pct(sorted, 0.05), last) * 0.995);
    const upper = _round(Math.max(_pct(sorted, 0.95), last) * 1.005);
    const fee = _num(opts.makerFee) ? opts.makerFee : 0.0002;
    const step = Math.max(0.005, 4 * fee);
    const ratio = upper / lower;
    const grids = Math.max(5, Math.min(100, Math.floor(Math.log(ratio) / Math.log(1 + step))));
    return { lower, upper, grids, spacing: ratio > 1.3 ? 'geometric' : 'arithmetic' };
}

/** Inchide tot la pret (taker) — oprirea manuala „close" a botului. */
function closeAll(s, price, reason) { return _closeAll(s, price, reason); }

module.exports = {
    closeAll, pathOf: _path,
    buildLevels, minStepPct, validate, init, pendingOrders, fill, move, position, unrealized, equity,
    simulate, estimateLiquidation, suggest, MAINT_RATE,
};
