'use strict';
// [b511] ZEUS GRID livrarea 2 — LACATELE, aplicate pe SERVER (nu doar pe ecran):
//   grid pornit pe un mediu → AT nu se poate arma pe acel mediu; ARES nu se poate porni (e pe tot contul);
//   AT armat pe mediu / ARES pornit → grid-ul nu porneste; kill switch → grid-ul se opreste.
// Conturi fantoma (id-uri pe care nu le are nimeni), baza temporara a suitei.
jest.mock('../../server/routes/marketProxy', () => ({
    fetchKlines: jest.fn(async () => [[Date.UTC(2026, 11, 6, 10, 0), 100, 100, 100, 100]]),
}));
const serverAT = require('../../server/services/serverAT');
const serverAres = require('../../server/services/serverAres');
const gridBot = require('../../server/services/grid/gridBot');
const { db } = require('../../server/services/database');

const U = 987611, V = 987612;
const params = { env: 'demo', symbol: 'BTCUSDT', lower: 90, upper: 110, grids: 4, spacing: 'arithmetic', direction: 'neutral', investment: 1000, leverage: 1 };
let t = Date.UTC(2026, 11, 6, 10, 0, 30);
const next = () => (t += 10000);

beforeEach(() => {
    db.prepare('DELETE FROM grid_fills').run();
    db.prepare('DELETE FROM grid_bots').run();
    gridBot._resetForTest();
    for (const u of [U, V]) {
        serverAT.toggleActive(u, false, 'demo');
        serverAT.toggleActive(u, false, 'live');
        serverAres.setAresActive(u, false);
        try { serverAT.resetKill(u); } catch (_) { /* */ }
    }
});

describe('grid pornit → AT si ARES au lacat (pe server)', () => {
    test('AT nu se arma pe DEMO; mesajul spune de ce si ce faci', async () => {
        expect((await gridBot.start(U, params, next())).ok).toBe(true);
        const r = serverAT.toggleActive(U, true, 'demo');
        expect(r.ok).toBe(false);
        expect(r.error).toBe('GRID_RUNNING');
        expect(r.detail).toMatch(/Zeus Grid is running on BTCUSDT \(DEMO\)/);
        expect(r.detail).toMatch(/stop the grid/i);
        expect(serverAT.getFullState(U).atActiveDemo).toBe(false);
    });
    test('AT pe LIVE nu e atins de un grid pe DEMO (lacatul e pe mediu)', async () => {
        await gridBot.start(U, params, next());
        expect(serverAT.isATArmedFor(U, 'live')).toBe(false);
        // mediul LIVE nu are grid → toggle-ul nu e refuzat de grid (poate fi refuzat de altceva, ex. fara chei)
        const r = serverAT.toggleActive(U, true, 'live');
        expect(r.error).not.toBe('GRID_RUNNING');
        serverAT.toggleActive(U, false, 'live');
    });
    test('ARES nu porneste cat timp un grid ruleaza pe cont', async () => {
        await gridBot.start(U, params, next());
        const r = serverAres.setAresActive(U, true);
        expect(r).toBe(false);
        expect(serverAres.getAresActive(U)).toBe(false);
        expect(serverAres.gridBlockReason(U)).toMatch(/Zeus Grid is running/);
    });
    test('oprirea AT ramane mereu permisa', async () => {
        await gridBot.start(U, params, next());
        expect(serverAT.toggleActive(U, false, 'demo').ok).toBe(true);
    });
    test('starea AT trimisa clientului spune ce grid ruleaza', async () => {
        await gridBot.start(U, params, next());
        expect(serverAT.getFullState(U).gridRunning).toEqual([expect.objectContaining({ env: 'demo', symbol: 'BTCUSDT' })]);
        expect(serverAT.getFullState(V).gridRunning).toEqual([]);
    });
});

describe('AT armat / ARES pornit → grid-ul are lacat', () => {
    test('AT armat pe DEMO → grid-ul nu porneste pe DEMO', async () => {
        expect(serverAT.toggleActive(U, true, 'demo').ok).toBe(true);
        const r = await gridBot.start(U, params, next());
        expect(r.ok).toBe(false);
        expect(r.error).toMatch(/AutoTrade is armed on DEMO/);
        expect(r.code).toBe('AT_ACTIVE');
    });
    test('ARES pornit → grid-ul nu porneste', async () => {
        expect(serverAres.setAresActive(U, true)).toBe(true);
        const r = await gridBot.start(U, params, next());
        expect(r.ok).toBe(false);
        expect(r.code).toBe('ARES_ACTIVE');
        expect(r.error).toMatch(/Turn ARES OFF/);
    });
    test('alt cont nu e afectat', async () => {
        serverAT.toggleActive(U, true, 'demo');
        expect((await gridBot.start(V, params, next())).ok).toBe(true);
    });
});

describe('kill switch-ul opreste si grid-ul', () => {
    test('kill manual → botul se opreste cu motivul kill_switch', async () => {
        await gridBot.start(U, params, next());
        serverAT.activateKillSwitch(U);
        const b = gridBot.list(U).bots[0];
        expect(b.status).toBe('stopped');
        expect(b.stopReason).toBe('kill_switch');
    });
    test('cu kill switch activ, grid-ul nu porneste', async () => {
        serverAT.activateKillSwitch(U);
        const r = await gridBot.start(U, params, next());
        expect(r.ok).toBe(false);
        expect(r.code).toBe('KILL_ACTIVE');
    });
});
