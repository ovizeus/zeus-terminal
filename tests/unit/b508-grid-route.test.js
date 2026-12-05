'use strict';
// [b508] ZEUS GRID — ruta simulatorului: istoric pe pagini, validare, ritm pe utilizator, poarta BETA.
jest.mock('../../server/routes/marketProxy', () => {
    const fn = jest.fn();
    return { fetchKlines: fn };
});
const proxy = require('../../server/routes/marketProxy');
const grid = require('../../server/routes/grid');
const { classify } = require('../../server/middleware/viewerGate');

function candles(endTime, n, stepMs, price) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
        const t = endTime - (i + 1) * stepMs + 1;
        const p = price + 5 * Math.sin(t / (stepMs * 40));
        out.push([t, p, p + 0.3, p - 0.3, p]);
    }
    return out;
}

beforeEach(() => {
    grid._resetForTest();
    proxy.fetchKlines.mockReset();
    proxy.fetchKlines.mockImplementation(async (sym, interval, lim, endTime) => candles(endTime, lim, grid.INTERVAL_MS[interval], 100));
});

describe('planul de istoric', () => {
    test('7 zile → 5m, 30 zile → 15m, 90 zile → 1h; cel mult 3 pagini', () => {
        expect(grid.historyPlan(7).interval).toBe('5m');
        expect(grid.historyPlan(30).interval).toBe('15m');
        expect(grid.historyPlan(90).interval).toBe('1h');
        for (const d of [1, 7, 14, 30, 60, 90]) expect(grid.historyPlan(d).pages).toBeLessThanOrEqual(3);
    });
});

describe('loadHistory', () => {
    test('aduce pagini legate, fara dubluri, in ordine, si capatul pe ora intreaga', async () => {
        const now = Date.UTC(2026, 11, 5, 14, 37);
        const kl = await grid.loadHistory('BTCUSDT', 7, now);
        expect(kl.length).toBe(7 * 288);
        for (let i = 1; i < kl.length; i++) expect(kl[i][0]).toBeGreaterThan(kl[i - 1][0]);
        const ends = proxy.fetchKlines.mock.calls.map((c) => c[3]);
        expect((ends[0] + 1) % 3600000).toBe(0);
    });
});

describe('runSimulation', () => {
    const body = { symbol: 'BTCUSDT', days: 7, lower: 95, upper: 105, grids: 10, spacing: 'arithmetic', direction: 'neutral', investment: 500, leverage: 2 };
    test('raspuns complet, curba redusa', async () => {
        const r = await grid.runSimulation(1, body, Date.UTC(2026, 11, 5, 14));
        expect(r.ok).toBe(true);
        expect(r.equity.length).toBeLessThanOrEqual(240);
        expect(r.price.length).toBeLessThanOrEqual(240);
        expect(r.levels.length).toBe(11);
        expect(typeof r.aprPct).toBe('number');
        expect(r).toHaveProperty('liquidation');
        expect(r.fees).toBeGreaterThan(0);
    });
    test('moneda aiurea sau zile aiurea → refuz, fara apel la bursa', async () => {
        expect((await grid.runSimulation(1, { ...body, symbol: 'BTC/USDT;' })).ok).toBe(false);
        expect((await grid.runSimulation(1, { ...body, days: 365 })).ok).toBe(false);
        expect(proxy.fetchKlines).not.toHaveBeenCalled();
    });
    test('ritm: a doua simulare in 3 s e refuzata pentru acelasi cont', async () => {
        const t = Date.UTC(2026, 11, 5, 14);
        expect((await grid.runSimulation(7, body, t)).ok).toBe(true);
        const r = await grid.runSimulation(7, body, t + 1000);
        expect(r.ok).toBe(false);
        expect(r.status).toBe(429);
        expect((await grid.runSimulation(8, body, t + 1000)).ok).toBe(true);
    });
});

describe('poarta BETA', () => {
    test('viewerii nu au acces la /api/grid', () => {
        expect(classify('POST', '/api/grid/simulate').allowed).toBe(false);
        expect(classify('GET', '/api/grid/suggest').allowed).toBe(false);
        expect(classify('POST', '/api/grid/simulate').feature).toBe('grid');
    });
});
