'use strict';
// [b483 2026-12-04] Gate.io futures — cele mai riscante parti: monede ↔ CONTRACTE, sensul SL/TP,
// inchiderea totala, modul hedge, si ca o cantitate sub minim nu lasa urme (nici rand, nici ordin).
const Database = require('better-sqlite3');
const TEST_DB = '/tmp/zeus-gate-ops-test-' + Date.now() + '.db';
const mockDb = new Database(TEST_DB);
mockDb.exec(`
    CREATE TABLE at_positions (seq INTEGER PRIMARY KEY, data TEXT, status TEXT DEFAULT 'OPEN', user_id INTEGER, exchange TEXT DEFAULT 'gate', created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE at_closed (seq INTEGER PRIMARY KEY, data TEXT NOT NULL, closed_at TEXT NOT NULL DEFAULT (datetime('now')), user_id INTEGER, exchange TEXT DEFAULT 'gate');
    CREATE TABLE position_events (id INTEGER PRIMARY KEY, position_seq INTEGER NOT NULL, user_id INTEGER NOT NULL, exchange TEXT NOT NULL, event_type TEXT NOT NULL, from_state TEXT, to_state TEXT, payload TEXT NOT NULL DEFAULT '{}', cycle_no INTEGER, ts INTEGER NOT NULL);
    CREATE TABLE emergency_close_queue (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, symbol TEXT NOT NULL, exchange TEXT NOT NULL, qty TEXT NOT NULL, decision_key TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, resolved_at INTEGER, resolved_by TEXT);
    CREATE TABLE audit_log (id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT, details TEXT, created_at TEXT DEFAULT (datetime('now')));
`);
jest.mock('../../server/services/database', () => ({ db: mockDb }));
const mockSend = jest.fn(async () => { throw new Error('real network must not be used in unit tests'); });
jest.mock('../../server/services/gateSigner', () => ({ sendSignedRequest: (...a) => mockSend(...a) }));
jest.mock('../../server/services/orderLock', () => ({ acquire: jest.fn(async () => true), release: jest.fn() }));
jest.mock('../../server/services/telegram', () => ({ alertCritical: jest.fn(), sendToUser: jest.fn() }));
jest.mock('../../server/services/serverAT', () => ({ setGlobalHalt: jest.fn() }));

const g = require('../../server/services/gateOps');
const creds = { exchange: 'gate', mode: 'live', apiKey: 'k', apiSecret: 's', baseUrl: 'https://api.gateio.ws/api/v4' };
const BTC = { quanto_multiplier: '0.0001', order_size_min: '1', order_size_max: '1000000', order_price_round: '0.1', leverage_max: '125' };
const ok = (data) => ({ status: 200, ok: true, data });
const bad = (label, message, status = 400) => ({ status, ok: false, data: { label, message } });
const params = (o = {}) => ({ symbol: 'BTCUSDT', side: 'LONG', qty: '0.003', entryType: 'MARKET', sl: { price: '49000' }, tp: { price: '52000' }, leverage: 10, decisionKey: 'dk_' + Date.now(), source: 'auto', ...o });

/** inregistreaza ce pleaca spre Gate, pe ordinea apelurilor */
function record() {
  const calls = [];
  const orig = g._getLastDispatch;
  return { calls, take: () => { const d = orig(); if (d) calls.push(JSON.parse(JSON.stringify(d))); } };
}

beforeEach(() => {
  g._resetSyntheticQueue();
  mockSend.mockClear();
  mockDb.exec('DELETE FROM at_positions; DELETE FROM position_events; DELETE FROM at_closed; DELETE FROM emergency_close_queue;');
});

describe('symbols and sizes', () => {
  test('BTCUSDT ↔ BTC_USDT', () => {
    expect(g.toGateContract('BTCUSDT')).toBe('BTC_USDT');
    expect(g.toGateContract('BTC_USDT')).toBe('BTC_USDT');
    expect(g.fromGateContract('ETH_USDT')).toBe('ETHUSDT');
  });
  test('coins → whole contracts, rounded DOWN, floating noise handled', () => {
    const info = { contract: 'BTC_USDT', multiplier: 0.0001, sizeMin: 1, sizeMax: 1e6 };
    expect(g._toContracts('0.003', info)).toBe(30);       // 0.003/0.0001 = 29.999999999999996
    expect(g._toContracts('0.00349', info)).toBe(34);     // never more than asked
    expect(g._toCoins(30, info)).toBe(0.003);
    expect(g._toCoins(-30, info)).toBe(0.003);
    const doge = { contract: 'DOGE_USDT', multiplier: 10, sizeMin: 1, sizeMax: 1e6 };
    expect(g._toContracts('125', doge)).toBe(12);
    expect(g._toCoins(12, doge)).toBe(120);
  });
  test('below the minimum is refused, never rounded up', () => {
    const info = { contract: 'BTC_USDT', multiplier: 0.0001, sizeMin: 1, sizeMax: 1e6 };
    expect(() => g._toContracts('0.00005', info)).toThrow(/minimum/);
  });
});

describe('SL/TP trigger orders', () => {
  const info = { contract: 'BTC_USDT', multiplier: 0.0001, priceRound: '0.1' };
  test('LONG: SL fires on a FALL (rule 2), TP on a RISE (rule 1); both close the whole long', () => {
    const sl = g._priceOrderBody(info, 'LONG', 'SL', 49000.04);
    expect(sl.trigger).toMatchObject({ rule: 2, price: '49000.0', strategy_type: 0, price_type: 1 });
    expect(sl.initial).toMatchObject({ contract: 'BTC_USDT', size: 0, price: '0', close: true, tif: 'ioc', reduce_only: true });
    expect(sl.order_type).toBe('close-long-position');
    expect(g._priceOrderBody(info, 'LONG', 'TP', 52000).trigger.rule).toBe(1);
  });
  test('SHORT: SL fires on a RISE (rule 1), TP on a FALL (rule 2)', () => {
    expect(g._priceOrderBody(info, 'SHORT', 'SL', 52000).trigger.rule).toBe(1);
    expect(g._priceOrderBody(info, 'SHORT', 'TP', 49000).trigger.rule).toBe(2);
    expect(g._priceOrderBody(info, 'SHORT', 'SL', 52000).order_type).toBe('close-short-position');
  });
});

describe('placeEntry', () => {
  test('LONG market entry sends +contracts, price 0 ioc, then SL and TP; row OPEN with coin qty', async () => {
    const sent = [];
    g._enqueueSynthetic(ok(BTC));
    g._enqueueSynthetic(ok({ id: 111, status: 'finished', finish_as: 'filled', size: 30, left: 0, fill_price: '50000' }));
    g._enqueueSynthetic(ok({ id: 222 }));
    g._enqueueSynthetic(ok({ id: 333 }));
    const r = await g.placeEntry(1, params(), creds);
    expect(r.ok).toBe(true);
    expect(r.filledQty).toBe('0.003');
    expect(r.slOrderId).toBe('222');
    expect(r.tpOrderId).toBe('333');
    expect(r.rawExchange).toBe('gate');
    const row = mockDb.prepare('SELECT status, exchange, data FROM at_positions WHERE seq=?').get(r.seq);
    expect(row.status).toBe('OPEN');
    expect(row.exchange).toBe('gate');
    expect(JSON.parse(row.data)).toMatchObject({ qty: '0.003', gateContracts: 30, slOrderId: '222' });
    expect(mockSend).not.toHaveBeenCalled();
    void sent;
  });

  test('SHORT entry sends NEGATIVE contracts', async () => {
    g._enqueueSynthetic(ok(BTC));
    g._enqueueSynthetic(ok({ id: 1, status: 'finished', size: -30, left: 0, fill_price: '50000' }));
    const r = await g.placeEntry(1, params({ side: 'SHORT', sl: null, tp: null }), creds);
    expect(r.ok).toBe(true);
    const d = g._getLastDispatch();
    expect(d.path).toBe('/futures/usdt/orders');
    expect(d.params).toMatchObject({ contract: 'BTC_USDT', size: '-30', price: '0', tif: 'ioc' });
  });

  test('a qty below one contract is refused with NO row and NO order', async () => {
    g._enqueueSynthetic(ok(BTC));
    const r = await g.placeEntry(1, params({ qty: '0.00005' }), creds);
    expect(r.ok).toBe(false);
    expect(String(r.error.message)).toMatch(/minimum/);
    expect(mockDb.prepare('SELECT COUNT(*) n FROM at_positions').get().n).toBe(0);
    expect(g._getLastDispatch().path).toBe('/futures/usdt/contracts/BTC_USDT');
  });

  test('rejected entry → CANCELLED, error label surfaced', async () => {
    g._enqueueSynthetic(ok(BTC));
    g._enqueueSynthetic(bad('INSUFFICIENT_AVAILABLE', 'balance not enough'));
    const r = await g.placeEntry(1, params(), creds);
    expect(r.ok).toBe(false);
    expect(r.error.label).toBe('INSUFFICIENT_AVAILABLE');
  });

  test('IOC that filled nothing is NOT treated as an open position', async () => {
    g._enqueueSynthetic(ok(BTC));
    g._enqueueSynthetic(ok({ id: 5, status: 'finished', finish_as: 'ioc', size: 30, left: 30 }));
    const r = await g.placeEntry(1, params(), creds);
    expect(r.ok).toBe(false);
    expect(String(r.error.message)).toMatch(/not filled/);
  });

  test('partial IOC fill: the row records what actually filled', async () => {
    g._enqueueSynthetic(ok(BTC));
    g._enqueueSynthetic(ok({ id: 6, status: 'finished', size: 30, left: 10, fill_price: '50000' }));
    g._enqueueSynthetic(ok({ id: 7 }));
    const r = await g.placeEntry(1, params({ tp: null }), creds);
    expect(r.ok).toBe(true);
    expect(r.filledQty).toBe('0.002');
  });

  test('SL fails 3x → emergency close of the whole position (size 0 + close)', async () => {
    g._enqueueSynthetic(ok(BTC));
    g._enqueueSynthetic(ok({ id: 8, status: 'finished', size: 30, left: 0, fill_price: '50000' }));
    g._enqueueSynthetic(bad('INVALID_PARAM_VALUE', 'x'));
    g._enqueueSynthetic(bad('INVALID_PARAM_VALUE', 'x'));
    g._enqueueSynthetic(bad('INVALID_PARAM_VALUE', 'x'));
    g._enqueueSynthetic(ok({ id: 9, status: 'finished', size: -30, left: 0 }));
    const r = await g.placeEntry(1, params({ tp: null }), creds);
    expect(r.ok).toBe(false);
    expect(r.catastrophic).toBeUndefined();
    const d = g._getLastDispatch();
    expect(d.params).toMatchObject({ contract: 'BTC_USDT', size: '0', price: '0', tif: 'ioc', close: true });
  }, 15000);
});

describe('closePosition', () => {
  test('cancels SL/TP triggers, then closes the whole position', async () => {
    const seq = mockDb.prepare(`INSERT INTO at_positions (data, status, user_id, exchange) VALUES (?, 'OPEN', 1, 'gate')`).run(JSON.stringify({ symbol: 'BTCUSDT', qty: '0.003', slOrderId: '222', tpOrderId: '333' })).lastInsertRowid;
    g._enqueueSynthetic(ok(BTC));
    g._enqueueSynthetic(ok({}));
    g._enqueueSynthetic(ok({}));
    g._enqueueSynthetic(ok({ id: 77, status: 'finished', size: -30, left: 0, fill_price: '51000' }));
    const r = await g.closePosition(1, { seq: Number(seq), symbol: 'BTCUSDT', side: 'LONG', qty: '0.003', decisionKey: 'c1', source: 'auto' }, creds);
    expect(r.ok).toBe(true);
    expect(r.filledQty).toBe('0.003');
    expect(g._getLastDispatch().params).toMatchObject({ size: '0', close: true });
    expect(mockDb.prepare('SELECT COUNT(*) n FROM at_positions').get().n).toBe(0);
    expect(mockDb.prepare('SELECT exchange FROM at_closed WHERE seq=?').get(Number(seq)).exchange).toBe('gate');
  });
});

describe('account and positions', () => {
  test('hedge (dual) mode is refused with a clear message before any order', async () => {
    g._enqueueSynthetic(ok({ in_dual_mode: true, position_mode: 'dual' }));
    const r = await g.ensureSymbolReady(1, { symbol: 'BTCUSDT', leverage: 10 }, creds);
    expect(r.ok).toBe(false);
    expect(String(r.error.message)).toMatch(/HEDGE/);
  });
  test('single mode sets leverage via QUERY param', async () => {
    g._enqueueSynthetic(ok({ in_dual_mode: false, position_mode: 'single' }));
    g._enqueueSynthetic(ok({}));
    const r = await g.ensureSymbolReady(1, { symbol: 'BTCUSDT', leverage: 10 }, creds);
    expect(r.ok).toBe(true);
    const d = g._getLastDispatch();
    expect(d.path).toBe('/futures/usdt/positions/BTC_USDT/leverage');
    expect(d.options.query).toEqual({ leverage: '10' });
  });
  test('positions come back in COINS with the right side', async () => {
    g._enqueueSynthetic(ok([{ contract: 'BTC_USDT', size: '-30', entry_price: '50000', mark_price: '49900', unrealised_pnl: '0.3', leverage: '10' }, { contract: 'ETH_USDT', size: '0' }]));
    g._enqueueSynthetic(ok(BTC));
    const p = await g.getPositions(1, {}, creds);
    expect(p).toEqual([expect.objectContaining({ symbol: 'BTCUSDT', side: 'SHORT', qty: '0.003', marginMode: 'ISOLATED', rawExchange: 'gate' })]);
  });
  test('a failed positions poll THROWS (never reads as "no positions")', async () => {
    g._enqueueSynthetic(bad('INVALID_KEY', 'bad key', 401));
    await expect(g.getPositions(1, {}, creds)).rejects.toMatchObject({ message: expect.stringMatching(/getPositions failed/) });
  });
  test('balance: unified cross_available wins, errors throw instead of reading 0', async () => {
    g._enqueueSynthetic(ok({ currency: 'USDT', total: '100', available: '0', cross_available: '87.5', unrealised_pnl: '1' }));
    const b = await g.getBalance(1, creds);
    expect(b).toMatchObject({ availableBalance: '87.5', walletBalance: '100', rawExchange: 'gate' });
    g._enqueueSynthetic(bad('INVALID_SIGNATURE', 'sig', 401));
    await expect(g.getBalance(1, creds)).rejects.toMatchObject({ label: 'INVALID_SIGNATURE' });
  });
});
