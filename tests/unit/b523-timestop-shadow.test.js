'use strict';
// [b523] Umbra time-stop + marcajul „SL nemutat" — DOAR masuratori, nimic pe bani.
const ts = require('../../server/services/timeStopShadow');

const T0 = 1_700_000_000_000;
const MIN = 60_000;
function pos(side, extra) { return Object.assign({ side, price: 100, size: 100, lev: 10, ts: T0 }, extra || {}); }
// cum face serverAT inainte de track: min/max pe durata pozitiei
function tick(p, price, at) {
    if (!p._minPrice || price < p._minPrice) p._minPrice = price;
    if (!p._maxPrice || price > p._maxPrice) p._maxPrice = price;
    ts.track(p, price, at);
}

describe('umbra time-stop', () => {
    test('pragurile sunt 10/20/30 min si +0,1%', () => {
        expect(ts.CHECKPOINTS_MIN).toEqual([10, 20, 30]);
        expect(ts.MFE_MIN_PCT).toBe(0.1);
    });

    test('LONG care n-a mers niciodata +0,1% → la 10 min ar fi taiat, cu PnL-ul de atunci', () => {
        const p = pos('LONG');
        tick(p, 100.05, T0 + 2 * MIN);
        tick(p, 99.5, T0 + 9 * MIN);
        expect(p._tsShadow).toBeUndefined();          // inainte de 10 min nu scrie nimic
        tick(p, 99.6, T0 + 10 * MIN + 500);
        const c = p._tsShadow['10'];
        expect(c.cut).toBe(true);
        expect(c.mfePct).toBeCloseTo(0.05, 6);
        expect(c.pnlPct).toBeCloseTo(-0.4, 6);
        expect(c.pnl).toBeCloseTo(-4, 6);             // -0,4% × 100 × 10
        expect(c.price).toBe(99.6);
        expect(p._tsShadow['20']).toBeUndefined();
    });

    test('SHORT: favorabil e in jos; a ajuns la +0,2% → nu s-ar fi taiat', () => {
        const p = pos('SHORT');
        tick(p, 99.8, T0 + 3 * MIN);
        tick(p, 100.3, T0 + 11 * MIN);
        const c = p._tsShadow['10'];
        expect(c.cut).toBe(false);
        expect(c.mfePct).toBeCloseTo(0.2, 6);
        expect(c.pnl).toBeCloseTo(-3, 6);
    });

    test('fiecare prag se scrie o singura data; un tick tarziu le completeaza pe toate trecute', () => {
        const p = pos('LONG');
        tick(p, 99.9, T0 + 31 * MIN);                 // primul tick dupa 31 min (ex. dupa restart)
        expect(Object.keys(p._tsShadow).sort()).toEqual(['10', '20', '30']);
        const first = p._tsShadow['10'];
        tick(p, 95, T0 + 40 * MIN);
        expect(p._tsShadow['10']).toBe(first);
        expect(p._tsShadow['10'].price).toBe(99.9);
    });

    test('date lipsa (fara ts, fara intrare, pret NaN) → nu face nimic si nu arunca', () => {
        const a = pos('LONG', { ts: undefined }); tick(a, 99, T0 + 20 * MIN);
        const b = pos('LONG', { price: 0 }); ts.track(b, 99, T0 + 20 * MIN);
        const c = pos('LONG'); ts.track(c, NaN, T0 + 20 * MIN);
        expect(a._tsShadow).toBeUndefined();
        expect(b._tsShadow).toBeUndefined();
        expect(c._tsShadow).toBeUndefined();
        expect(() => ts.track(null, 1, 1)).not.toThrow();
    });
});

describe('marcajul „SL nemutat" la inchidere', () => {
    test('phaseChanges 0 → slMoved false; >0 → true; fara DSL → null', () => {
        expect(ts.dslMark({ phaseChanges: 0, active: true })).toEqual({ dslSlMoved: false, dslPhaseChanges: 0 });
        expect(ts.dslMark({ phaseChanges: 3, active: true })).toEqual({ dslSlMoved: true, dslPhaseChanges: 3 });
        expect(ts.dslMark(null)).toEqual({ dslSlMoved: null, dslPhaseChanges: null });
    });
});

describe('cablajul in serverAT (sursa)', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../server/services/serverAT.js'), 'utf8');
    test('track ruleaza in tick, dupa min/max, intr-un try', () => {
        const iMax = src.indexOf('pos._maxPrice = price');
        const iTs = src.indexOf('timeStopShadow.track(pos, price');
        expect(iTs).toBeGreaterThan(iMax);
        expect(src.slice(iTs - 20, iTs)).toMatch(/try \{\s*$/);
    });
    test('marcajul se pune la inchidere INAINTE de detach si nu atinge closeReason', () => {
        const fn = src.slice(src.indexOf('function _closePosition('));
        const iMark = fn.indexOf('timeStopShadow.dslMark(');
        const iDetach = fn.indexOf('serverDSL.detach(pos.seq)');
        expect(iMark).toBeGreaterThan(0);
        expect(iMark).toBeLessThan(iDetach);
        expect(fn.slice(iMark - 200, iMark + 200)).not.toMatch(/closeReason\s*=/);
    });
});
