'use strict';
// [b515] Notificari pe telefon pentru Zeus Grid: oprire (SL/TP/lichidare/pozitie inchisa pe bursa/
// kill switch) si iesirea din interval — o data pe iesire, plus revenirea. Nu la fiecare umplere.
const path = require('path');
const fs = require('fs');
const os = require('os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'grid-notify-'));
process.env.ZEUS_DB_PATH = path.join(DIR, 'test.db');
process.env.ZEUS_TEST_DISABLE_AUTH = '1';

const { db } = require('../../server/services/database');
const NE = require('../../server/services/notifyEvents');
const ND = require('../../server/services/notifyDevices');
const gridBot = require('../../server/services/grid/gridBot');
const gridReal = require('../../server/services/grid/gridReal');
const proxy = require('../../server/routes/marketProxy');
const { fakeExchange } = require('../helpers/gridFakeExchange');

const UID = 1;
const MIN = 60000;
const T0 = Math.floor(Date.parse('2026-12-06T10:00:30Z') / MIN) * MIN; // inceputul unui minut
let candles = [];
let spy;

beforeEach(() => {
    for (const t of ['notify_events', 'notify_prefs', 'notify_devices', 'grid_fills', 'grid_bots']) db.prepare(`DELETE FROM ${t}`).run();
    db.prepare('DELETE FROM users').run();
    db.prepare("INSERT INTO users (id, email, password_hash, role, approved, status) VALUES (1, 'u1@t.local', 'x', 'user', 1, 'active')").run();
    NE._resetForTest();
    ND.register(UID);
    gridBot._resetForTest();
    gridReal._resetForTest();
    candles = [];
    spy = jest.spyOn(proxy, 'fetchKlines').mockImplementation(async (sym, tf, lim) => {
        if (lim === 2 && candles.length === 0) return [[T0 - MIN, 100, 100, 100, 100], [T0, 100, 100, 100, 100]];
        return candles;
    });
});
afterEach(() => spy.mockRestore());
afterAll(() => { try { db.close(); } catch (_) {} try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (_) {} });

const k = (i, o, h, l, c) => [T0 + i * MIN, o, h, l, c];
const gridEvents = (now) => NE.forUser(UID, null, now).filter((e) => e.kind === 'grid');
const NEUTRAL = { env: 'demo', symbol: 'SOLUSDT', lower: 90, upper: 110, grids: 4, spacing: 'arithmetic', direction: 'neutral', investment: 400, leverage: 2 };

test('„Zeus Grid" e un fel nou de notificare, pornit implicit', () => {
    expect(NE.KINDS).toContain('grid');
    expect(NE.getPrefs(UID).grid).toBe(true);
    NE.setPrefs(UID, { grid: false });
    expect(NE.getPrefs(UID).grid).toBe(false);
});

test('DEMO: stop-loss atins → notificare cu moneda si motivul', async () => {
    await gridBot.start(UID, { ...NEUTRAL, direction: 'long', stopLoss: 85 }, T0 + 1000);
    candles = [k(1, 100, 100, 80, 82)];
    await gridBot.tick(T0 + 3 * MIN);
    const ev = gridEvents(T0 + 3 * MIN);
    expect(ev).toHaveLength(1);
    expect(ev[0].body).toMatch(/SOLUSDT \(DEMO\).*stop-loss/i);
});

test('DEMO: iese din interval → o singura notificare; revine → „back in range"', async () => {
    await gridBot.start(UID, NEUTRAL, T0 + 1000);
    candles = [k(1, 100, 115, 100, 115)];
    await gridBot.tick(T0 + 3 * MIN);
    candles = [k(1, 100, 115, 100, 115), k(2, 115, 117, 114, 116)];
    await gridBot.tick(T0 + 4 * MIN);
    let ev = gridEvents(T0 + 4 * MIN);
    expect(ev).toHaveLength(1);
    expect(ev[0].body).toMatch(/left the grid range \(above 110\.00\)/);
    expect(ev[0].body.split('\n')).toHaveLength(1); // a doua lumanare afara NU mai anunta
    candles = [k(1, 100, 115, 100, 115), k(2, 115, 117, 114, 116), k(3, 116, 116, 104, 105)];
    await gridBot.tick(T0 + 5 * MIN);
    ev = gridEvents(T0 + 5 * MIN);
    expect(ev[0].body).toMatch(/back in range/);
});

test('pe bursa: pozitia inchisa pe Binance → notificare', async () => {
    const ex = fakeExchange();
    gridReal._setAdapterForTest(ex.adapter);
    await gridBot.start(UID, { ...NEUTRAL, env: 'testnet', direction: 'long', stopLoss: 85 }, T0 + 1000);
    ex.setPrice(84);
    await gridReal.tick(T0 + 2 * MIN);
    await gridReal.tick(T0 + 2 * MIN + 10000);
    const ev = gridEvents(T0 + 3 * MIN);
    expect(ev.some((e) => /closed on Binance/.test(e.body))).toBe(true);
});

test('kill switch → notificare', async () => {
    await gridBot.start(UID, NEUTRAL, T0 + 1000);
    gridBot.haltAll(UID, 'kill_switch', T0 + 2 * MIN);
    const ev = gridEvents(T0 + 2 * MIN);
    expect(ev[0].body).toMatch(/kill switch/i);
});

test('umplerile NU trimit notificari (n-ar mai fi importante)', async () => {
    await gridBot.start(UID, NEUTRAL, T0 + 1000);
    candles = [k(1, 100, 106, 94, 101)];
    await gridBot.tick(T0 + 3 * MIN);
    expect(gridEvents(T0 + 3 * MIN)).toHaveLength(0);
});
