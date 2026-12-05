'use strict';
// [b508] ZEUS GRID — motorul simulatorului (acelasi motor il va folosi botul pe DEMO/TESTNET/LIVE).
const G = require('../../server/services/grid/gridEngine');

const base = { lower: 90, upper: 110, grids: 4, spacing: 'arithmetic', direction: 'neutral',
    investment: 1000, leverage: 1, makerFee: 0, takerFee: 0 };
// lumanare: [openTime, o, h, l, c]
const k = (t, o, h, l, c) => [t, o, h, l, c];

describe('niveluri', () => {
    test('aritmetic: pas egal in pret', () => {
        expect(G.buildLevels(90, 110, 4, 'arithmetic')).toEqual([90, 95, 100, 105, 110]);
    });
    test('geometric: pas egal in procent', () => {
        const L = G.buildLevels(100, 400, 2, 'geometric');
        expect(L.map((x) => +x.toFixed(6))).toEqual([100, 200, 400]);
    });
});

describe('validare', () => {
    test('refuza intervalul intors, prea putine/multe trepte, efect de levier aiurea', () => {
        expect(G.validate({ ...base, lower: 110, upper: 90 }).ok).toBe(false);
        expect(G.validate({ ...base, grids: 1 }).ok).toBe(false);
        expect(G.validate({ ...base, grids: 101 }).ok).toBe(false);
        expect(G.validate({ ...base, leverage: 0 }).ok).toBe(false);
        expect(G.validate({ ...base, leverage: 21 }).ok).toBe(false);
        expect(G.validate(base).ok).toBe(true);
    });
    test('refuza treptele care nu acopera comisionul dus-intors', () => {
        const r = G.validate({ ...base, lower: 100, upper: 100.2, grids: 10, makerFee: 0.0002 });
        expect(r.ok).toBe(false);
        expect(r.error).toMatch(/fee/i);
    });
});

describe('simulare', () => {
    test('neutral: o cumparare la 95 si vanzarea la 100 = un ciclu cu profit', () => {
        // start 100 → coboara la 94 (cumpara la 95) → urca la 101 (vinde la 100)
        const r = G.simulate(base, [k(0, 100, 100, 100, 100), k(1, 100, 100, 94, 94), k(2, 94, 101, 94, 101)]);
        expect(r.cycles).toBe(1);
        const q = 1000 / (4 * 100);
        expect(r.gridProfit).toBeCloseTo(q * 5, 9);
    });
    test('neutral: si deasupra — vinde in short la 105, rascumpara la 100', () => {
        const r = G.simulate(base, [k(0, 100, 100, 100, 100), k(1, 100, 106, 100, 106), k(2, 106, 106, 99, 99)]);
        expect(r.cycles).toBe(1);
        expect(r.gridProfit).toBeCloseTo((1000 / 400) * 5, 9);
    });
    test('long: deschide la pornire treptele de deasupra si castiga cand urca', () => {
        const r = G.simulate({ ...base, direction: 'long' }, [k(0, 100, 100, 100, 100), k(1, 100, 111, 100, 111)]);
        expect(r.cycles).toBe(2); // treptele 100→105 si 105→110
        expect(r.position).toBeCloseTo(0, 9);
    });
    test('short: cand coboara isi inchide treptele deschise la pornire', () => {
        const r = G.simulate({ ...base, direction: 'short' }, [k(0, 100, 100, 100, 100), k(1, 100, 100, 89, 89)]);
        expect(r.cycles).toBe(2);
        expect(r.position).toBeCloseTo(0, 9);
    });
    test('comisioanele se scad', () => {
        const fee = { ...base, makerFee: 0.001 };
        const r = G.simulate(fee, [k(0, 100, 100, 100, 100), k(1, 100, 100, 94, 94), k(2, 94, 101, 94, 101)]);
        expect(r.fees).toBeGreaterThan(0);
        expect(r.netPnl).toBeCloseTo(r.gridProfit - r.fees + r.unrealized, 9);
    });
    test('stop-loss: inchide tot si se opreste', () => {
        const r = G.simulate({ ...base, direction: 'long', stopLoss: 85 },
            [k(0, 100, 100, 100, 100), k(1, 100, 100, 80, 80), k(2, 80, 120, 80, 120)]);
        expect(r.stopped).toBe('stop_loss');
        expect(r.position).toBe(0);
        expect(r.netPnl).toBeLessThan(0);
    });
    test('take-profit: inchide tot cand pretul atinge tinta', () => {
        const r = G.simulate({ ...base, direction: 'long', takeProfit: 112 }, [k(0, 100, 100, 100, 100), k(1, 100, 113, 100, 113)]);
        expect(r.stopped).toBe('take_profit');
        expect(r.position).toBe(0);
    });
    test('lichidare cu levier mare si cadere adanca', () => {
        const r = G.simulate({ ...base, direction: 'long', leverage: 20, lower: 95, upper: 105 },
            [k(0, 100, 100, 100, 100), k(1, 100, 100, 50, 50)]);
        expect(r.stopped).toBe('liquidated');
    });
    test('timpul in interval si curba de capital', () => {
        const r = G.simulate(base, [k(0, 100, 100, 100, 100), k(1, 100, 100, 100, 100), k(2, 100, 120, 100, 120), k(3, 120, 120, 120, 120)]);
        expect(r.inRangePct).toBeCloseTo(50, 5);
        expect(r.equity.length).toBe(4);
    });
});

describe('lichidarea estimata si sugestia', () => {
    test('long cu levier are pret de lichidare sub interval; fara levier, nu', () => {
        const hi = G.estimateLiquidation({ ...base, direction: 'long', leverage: 10 }, 100);
        expect(hi.down).toBeGreaterThan(0);
        expect(hi.down).toBeLessThan(100);
        const none = G.estimateLiquidation({ ...base, direction: 'long', leverage: 1 }, 100);
        expect(none.down).toBeNull();
    });
    test('sugestia da un interval care contine pretul si trepte care acopera comisionul', () => {
        const kl = [];
        for (let i = 0; i < 300; i++) { const p = 100 + 8 * Math.sin(i / 10); kl.push(k(i, p, p + 0.5, p - 0.5, p)); }
        const s = G.suggest(kl, { makerFee: 0.0002 });
        expect(s.lower).toBeLessThan(100);
        expect(s.upper).toBeGreaterThan(100);
        expect(s.grids).toBeGreaterThanOrEqual(5);
        expect(G.validate({ ...base, ...s, makerFee: 0.0002 }).ok).toBe(true);
    });
});
