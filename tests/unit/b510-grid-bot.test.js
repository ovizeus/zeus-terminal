'use strict';
// [b510] ZEUS GRID pas 2 — botul pe DEMO, pe SERVER. Fara Binance: ordinele sunt virtuale,
// umplute din lumanari INCHISE de 1 minut (acelasi drum O→L→H→C ca simulatorul).
jest.mock('../../server/routes/marketProxy', () => ({ fetchKlines: jest.fn() }));
const proxy = require('../../server/routes/marketProxy');
const bot = require('../../server/services/grid/gridBot');
const { db } = require('../../server/services/database');

const MIN = 60000;
const T0 = Date.UTC(2026, 11, 6, 10, 0); // ora rotunda
// piata virtuala: lumanari de 1m indexate dupa openTime
let market = new Map();
function setCandle(t, o, h, l, c) { market.set(t, [t, o, h, l, c]); }
proxy.fetchKlines.mockImplementation(async (sym, interval, lim, endTime) => {
    const end = endTime != null ? endTime : Infinity;
    const rows = [...market.values()].filter((k) => k[0] <= end).sort((a, b) => a[0] - b[0]);
    return rows.slice(-lim);
});

const params = { symbol: 'BTCUSDT', lower: 90, upper: 110, grids: 4, spacing: 'arithmetic', direction: 'neutral', investment: 1000, leverage: 1 };

beforeEach(() => {
    market = new Map();
    db.prepare('DELETE FROM grid_fills').run();
    db.prepare('DELETE FROM grid_bots').run();
    bot._resetForTest();
});

async function startAt(now, price, p = params, uid = 1) {
    setCandle(now - (now % MIN), price, price, price, price); // lumanarea in formare
    return bot.start(uid, { env: 'demo', ...p }, now);
}

describe('pornire', () => {
    test('porneste pe DEMO la pretul curent; TESTNET/LIVE inca nu', async () => {
        const r = await startAt(T0 + 30000, 100);
        expect(r.ok).toBe(true);
        expect(r.bot.status).toBe('running');
        expect(r.bot.startPrice).toBe(100);
        expect((await bot.start(1, { env: 'live', ...params }, T0 + 40000)).ok).toBe(false);
        expect((await bot.start(1, { env: 'testnet', ...params }, T0 + 40000)).ok).toBe(false);
    });
    test('un singur bot pornit pe mediu, pe cont', async () => {
        await startAt(T0 + 30000, 100);
        const r = await bot.start(1, { env: 'demo', ...params }, T0 + 50000);
        expect(r.ok).toBe(false);
        expect(r.error).toMatch(/already running/i);
        expect((await startAt(T0 + 60000, 100, params, 2)).ok).toBe(true); // alt cont, liber
    });
    test('setari gresite → refuz, nimic salvat', async () => {
        const r = await startAt(T0, 100, { ...params, upper: 80 });
        expect(r.ok).toBe(false);
        expect(db.prepare('SELECT COUNT(*) n FROM grid_bots').get().n).toBe(0);
    });
});

describe('rularea', () => {
    test('umple din lumanarile INCHISE si scrie fiecare umplere', async () => {
        await startAt(T0 + 30000, 100);
        setCandle(T0 + MIN, 100, 100, 94, 94);       // cumpara la 95
        setCandle(T0 + 2 * MIN, 94, 101, 94, 101);   // vinde la 100 → 1 ciclu
        await bot.tick(T0 + 3 * MIN + 1000);
        const b = bot.list(1).bots[0];
        expect(b.cycles).toBe(1);
        expect(b.gridProfit).toBeCloseTo((1000 / 400) * 5, 6);
        const fills = bot.list(1).fills;
        expect(fills.map((f) => f.action)).toEqual(['sell', 'buy']); // cele mai noi primele
    });
    test('lumanarea in formare NU se foloseste (ar umple de doua ori)', async () => {
        await startAt(T0 + 30000, 100);
        setCandle(T0 + MIN, 100, 100, 94, 94); // inca se formeaza la T0+1m30s
        await bot.tick(T0 + MIN + 30000);
        expect(bot.list(1).bots[0].buys).toBe(0);
        await bot.tick(T0 + 2 * MIN + 1000);
        expect(bot.list(1).bots[0].buys).toBe(1);
    });
    test('tick repetat nu umple de doua ori aceeasi lumanare', async () => {
        await startAt(T0 + 30000, 100);
        setCandle(T0 + MIN, 100, 100, 94, 94);
        await bot.tick(T0 + 2 * MIN + 1000);
        await bot.tick(T0 + 2 * MIN + 21000);
        expect(bot.list(1).bots[0].buys).toBe(1);
    });
    test('dupa restart (stare din baza) recupereaza lumanarile pierdute', async () => {
        await startAt(T0 + 30000, 100);
        for (let i = 1; i <= 30; i++) setCandle(T0 + i * MIN, 100, 100, 100, 100);
        setCandle(T0 + 31 * MIN, 100, 100, 94, 94);
        setCandle(T0 + 32 * MIN, 94, 101, 94, 101);
        bot._resetForTest(); // „restart": nimic in memorie
        await bot.tick(T0 + 40 * MIN);
        expect(bot.list(1).bots[0].cycles).toBe(1);
    });
    test('stop-loss atins → botul se opreste singur, cu motiv', async () => {
        await startAt(T0 + 30000, 100, { ...params, direction: 'long', stopLoss: 85 });
        setCandle(T0 + MIN, 100, 100, 80, 80);
        await bot.tick(T0 + 2 * MIN + 1000);
        const b = bot.list(1).bots[0];
        expect(b.status).toBe('stopped');
        expect(b.stopReason).toBe('stop_loss');
        expect(b.position).toBe(0);
    });
});

describe('oprire', () => {
    test('„close" inchide pozitia la pretul curent; „cancel" o lasa (virtuala) si o arata', async () => {
        const r = await startAt(T0 + 30000, 100, { ...params, direction: 'long' });
        setCandle(T0 + MIN, 100, 102, 100, 102);
        const s = await bot.stop(1, r.bot.id, 'close', T0 + 2 * MIN);
        expect(s.ok).toBe(true);
        const b = bot.list(1).bots[0];
        expect(b.status).toBe('stopped');
        expect(b.stopReason).toBe('manual_close');
        expect(b.position).toBe(0);

        const r2 = await startAt(T0 + 3 * MIN, 100, { ...params, direction: 'long' });
        const s2 = await bot.stop(1, r2.bot.id, 'cancel', T0 + 3 * MIN + 5000);
        expect(s2.ok).toBe(true);
        const b2 = bot.list(1).bots.find((x) => x.id === r2.bot.id);
        expect(b2.stopReason).toBe('manual_cancel');
        expect(b2.position).toBeGreaterThan(0);
    });
    test('nu poti opri botul altuia', async () => {
        const r = await startAt(T0 + 30000, 100);
        expect((await bot.stop(2, r.bot.id, 'close', T0 + MIN)).ok).toBe(false);
        expect(bot.list(1).bots[0].status).toBe('running');
    });
});
