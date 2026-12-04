'use strict';

// Task N — Periodic drift checker
// Every 15min, compare serverAT.getOpenPositions vs exchangeOps.getPositions
// per active user. Diff types: exchange-only, db-only, size-mismatch (>5%).
// 2 consecutive drift detections → globalHalt + Telegram P0 + audit.
// Clean check resets the consecutive counter. Defensive: getPositions
// failure does NOT count as drift (we don't have signal).

const path = require('path');

const serverATMock = {
    getOpenPositions: jest.fn(() => []),
    setGlobalHalt: jest.fn(),
    setUserHalt: jest.fn(), // [b488]
};
const exchangeOpsMock = { getPositions: jest.fn(() => Promise.resolve([])) };
// [P2c.2 2026-06-08] driftChecker enumerates active users via the RAW handle
// query (database.db.prepare 'SELECT DISTINCT user_id FROM exchange_accounts
// WHERE is_active=1') and audits via the MODULE-level database.auditLog. The old
// mock provided db.listActiveExchangeUsers (nonexistent in prod) + db.auditLog
// (raw handle has none) → driftChecker was inert + lost its audit. Mock the real
// interface so the test exercises production behaviour.
let _activeUsers = [];
const auditLogMock = jest.fn();
const dbMock = {
    prepare: jest.fn(() => ({ all: () => _activeUsers })),
};
const telegramMock = { sendToUser: jest.fn(() => Promise.resolve()) };
// [P2c.2] driftChecker now resolves the active exchange to also check it for
// exchange-only positions. Default active = binance for the legacy single-exchange tests.
const credentialStoreMock = {
    getExchangeCreds: jest.fn(() => ({ exchange: 'binance', mode: 'testnet' })),
    getExchangeCredsFor: jest.fn((uid, exchange) => ({ exchange, mode: 'testnet' })),
};

describe('driftChecker', () => {
    let dc;

    beforeEach(() => {
        jest.resetModules();
        serverATMock.getOpenPositions.mockReset().mockReturnValue([]);
        serverATMock.setGlobalHalt.mockReset();
        serverATMock.setUserHalt.mockReset();
        exchangeOpsMock.getPositions.mockReset().mockResolvedValue([]);
        _activeUsers = [];
        dbMock.prepare.mockClear();
        auditLogMock.mockReset();
        telegramMock.sendToUser.mockReset().mockResolvedValue({ ok: true });
        credentialStoreMock.getExchangeCreds.mockReset().mockReturnValue({ exchange: 'binance', mode: 'testnet' });
        jest.doMock(path.resolve(__dirname, '../../server/services/serverAT'), () => serverATMock);
        jest.doMock(path.resolve(__dirname, '../../server/services/exchangeOps'), () => exchangeOpsMock);
        jest.doMock(path.resolve(__dirname, '../../server/services/database'), () => ({ db: dbMock, auditLog: auditLogMock }));
        jest.doMock(path.resolve(__dirname, '../../server/services/telegram'), () => telegramMock);
        jest.doMock(path.resolve(__dirname, '../../server/services/credentialStore'), () => credentialStoreMock);
        dc = require('../../server/services/driftChecker');
        dc._reset();
    });

    afterEach(() => { dc.stop(); });

    test('matching positions → no drift', async () => {
        serverATMock.getOpenPositions.mockReturnValue([{ userId: 42, symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        exchangeOpsMock.getPositions.mockResolvedValue([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        const result = await dc.checkUser(42);
        expect(result.driftDetected).toBe(false);
        expect(serverATMock.setGlobalHalt).not.toHaveBeenCalled();
    });

    // [DEMO DRIFT FALSE-HALT 2026-10-08] A DEMO position is simulated — there is
    // nothing on the exchange to compare it to — but demo rows carry
    // exchange:'binance', so groupPositionsByExchange filed them under binance
    // and every one was flagged dbOnly. Live proof: at 00:55 the halt armed with
    // DRIFT_DETECTED {"dbOnly":1} naming BNBUSDT SHORT, which is a demo
    // position, and 1079 live entries were blocked over the next 16 hours.
    // Demo trading must never halt live trading.
    test('a DEMO position is NOT compared against the exchange', async () => {
        serverATMock.getOpenPositions.mockReturnValue([
            { userId: 42, symbol: 'BNBUSDT', side: 'SHORT', qty: 13.63, exchange: 'binance', mode: 'demo' },
        ]);
        exchangeOpsMock.getPositions.mockResolvedValue([]);
        const result = await dc.checkUser(42);
        expect(result.diff.dbOnly.length).toBe(0);
        expect(result.driftDetected).toBe(false);
        expect(serverATMock.setGlobalHalt).not.toHaveBeenCalled();
    });

    test('demo rows do not mask a REAL drift on the same exchange', async () => {
        serverATMock.getOpenPositions.mockReturnValue([
            { userId: 42, symbol: 'BNBUSDT', side: 'SHORT', qty: 13.63, exchange: 'binance', mode: 'demo' },
            { userId: 42, symbol: 'ETHUSDT', side: 'LONG', qty: 1, exchange: 'binance', mode: 'live' },
        ]);
        exchangeOpsMock.getPositions.mockResolvedValue([]);
        const result = await dc.checkUser(42);
        expect(result.diff.dbOnly.map(d => d.symbol)).toEqual(['ETHUSDT']);
        expect(result.driftDetected).toBe(true);
    });

    test('a live position with no mode field is still compared (fail safe)', async () => {
        serverATMock.getOpenPositions.mockReturnValue([
            { userId: 42, symbol: 'BTCUSDT', side: 'LONG', qty: 0.01, exchange: 'binance' },
        ]);
        exchangeOpsMock.getPositions.mockResolvedValue([]);
        const result = await dc.checkUser(42);
        expect(result.diff.dbOnly.length).toBe(1);
    });

    test('exchange has position DB does not → drift', async () => {
        serverATMock.getOpenPositions.mockReturnValue([]);
        exchangeOpsMock.getPositions.mockResolvedValue([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        const result = await dc.checkUser(42);
        expect(result.driftDetected).toBe(true);
        expect(result.diff.exchangeOnly.length).toBe(1);
    });

    test('DB has position exchange does not → drift', async () => {
        serverATMock.getOpenPositions.mockReturnValue([{ userId: 42, symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        exchangeOpsMock.getPositions.mockResolvedValue([]);
        const result = await dc.checkUser(42);
        expect(result.driftDetected).toBe(true);
        expect(result.diff.dbOnly.length).toBe(1);
    });

    test('size mismatch > 5% → drift', async () => {
        serverATMock.getOpenPositions.mockReturnValue([{ userId: 42, symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        exchangeOpsMock.getPositions.mockResolvedValue([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0.015 }]);  // 50% diff
        const result = await dc.checkUser(42);
        expect(result.driftDetected).toBe(true);
        expect(result.diff.sizeMismatch.length).toBe(1);
    });

    test('size diff < 5% tolerated', async () => {
        serverATMock.getOpenPositions.mockReturnValue([{ userId: 42, symbol: 'BTCUSDT', side: 'LONG', qty: 0.010 }]);
        exchangeOpsMock.getPositions.mockResolvedValue([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0.0101 }]);  // 1% diff
        const result = await dc.checkUser(42);
        expect(result.driftDetected).toBe(false);
    });

    test('zero-qty exchange positions filtered out (not counted as drift)', async () => {
        serverATMock.getOpenPositions.mockReturnValue([]);
        exchangeOpsMock.getPositions.mockResolvedValue([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0 }]);
        const result = await dc.checkUser(42);
        expect(result.driftDetected).toBe(false);
    });

    test('drift requires 2 consecutive fails before halt', async () => {
        serverATMock.getOpenPositions.mockReturnValue([]);
        exchangeOpsMock.getPositions.mockResolvedValue([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        await dc.checkUser(42);
        expect(serverATMock.setGlobalHalt).not.toHaveBeenCalled();
        await dc.checkUser(42);  // 2nd consecutive
        // [b488] decis de operator (varianta A): drift-ul opreste DOAR contul, nu tot serverul
        expect(serverATMock.setUserHalt).toHaveBeenCalledWith(42, true, expect.stringMatching(/DRIFT_DETECTED/));
        expect(serverATMock.setGlobalHalt).not.toHaveBeenCalled();
        expect(telegramMock.sendToUser).toHaveBeenCalledWith(42, expect.stringMatching(/DRIFT/i));
        expect(auditLogMock).toHaveBeenCalledWith(42, 'DRIFT_DETECTED_HALT', expect.any(Object), null);
    });

    test('clean check resets consecutive counter', async () => {
        // 1st: drift
        serverATMock.getOpenPositions.mockReturnValueOnce([]);
        exchangeOpsMock.getPositions.mockResolvedValueOnce([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        await dc.checkUser(42);
        // 2nd: clean (matching)
        serverATMock.getOpenPositions.mockReturnValueOnce([{ userId: 42, symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        exchangeOpsMock.getPositions.mockResolvedValueOnce([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        await dc.checkUser(42);
        // 3rd: drift again — should NOT halt yet (counter reset)
        serverATMock.getOpenPositions.mockReturnValueOnce([]);
        exchangeOpsMock.getPositions.mockResolvedValueOnce([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        await dc.checkUser(42);
        expect(serverATMock.setGlobalHalt).not.toHaveBeenCalled();
    });

    test('getPositions failure → no drift signal (NOT counted)', async () => {
        serverATMock.getOpenPositions.mockReturnValue([]);
        exchangeOpsMock.getPositions.mockRejectedValue(new Error('network timeout'));
        const result = await dc.checkUser(42);
        expect(result.driftDetected).toBe(false);
        expect(result.error).toMatch(/network timeout/);
        // Twice failure → still no halt (we don't have signal to make decision)
        await dc.checkUser(42);
        expect(serverATMock.setGlobalHalt).not.toHaveBeenCalled();
    });

    test('halt does NOT re-fire on subsequent drift after initial halt (debounce)', async () => {
        serverATMock.getOpenPositions.mockReturnValue([]);
        exchangeOpsMock.getPositions.mockResolvedValue([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        await dc.checkUser(42);
        await dc.checkUser(42);  // halt fires
        await dc.checkUser(42);  // 3rd — should not re-halt
        await dc.checkUser(42);  // 4th
        expect(serverATMock.setUserHalt).toHaveBeenCalledTimes(1); // [b488] oprirea contului, nu globala
    });

    test('checkAllUsers iterates active exchange users (exchange_accounts WHERE is_active=1)', async () => {
        _activeUsers = [{ user_id: 42 }, { user_id: 99 }];
        await dc.checkAllUsers();
        expect(dbMock.prepare).toHaveBeenCalledWith(expect.stringMatching(/exchange_accounts.*is_active\s*=\s*1/is));
        expect(serverATMock.getOpenPositions).toHaveBeenCalledWith(42);
        expect(serverATMock.getOpenPositions).toHaveBeenCalledWith(99);
    });

    test('start() schedules periodic check, stop() clears it', () => {
        jest.useFakeTimers();
        _activeUsers = [];
        dc.start({ intervalMs: 10000 });
        jest.advanceTimersByTime(10001);
        expect(dbMock.prepare).toHaveBeenCalled();
        const callsBefore = dbMock.prepare.mock.calls.length;
        dc.stop();
        jest.advanceTimersByTime(20000);
        expect(dbMock.prepare.mock.calls.length).toBe(callsBefore);
        jest.useRealTimers();
    });

    // [P2c.2] Cross-exchange: a db position on a NON-active exchange must be checked
    // against ITS OWN exchange (via exchangeOverride), not the active one — otherwise
    // it is falsely flagged dbOnly → false global HALT after a switch.
    test('[P2c.2] db position on non-active exchange is checked against its own exchange (no false drift)', async () => {
        // Active = binance; the open position lives on bybit.
        serverATMock.getOpenPositions.mockReturnValue([{ userId: 42, symbol: 'BTCUSDT', side: 'LONG', qty: 0.01, exchange: 'bybit' }]);
        exchangeOpsMock.getPositions.mockImplementation((uid, params) => {
            const ex = params && params.exchangeOverride;
            if (ex === 'bybit') return Promise.resolve([{ symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
            return Promise.resolve([]); // binance (active) holds nothing
        });

        const result = await dc.checkUser(42);

        expect(result.driftDetected).toBe(false);
        expect(exchangeOpsMock.getPositions).toHaveBeenCalledWith(42, expect.objectContaining({ exchangeOverride: 'bybit' }));
        expect(serverATMock.setGlobalHalt).not.toHaveBeenCalled();
    });

    test('side mismatch (LONG vs SHORT) treated as separate positions → drift', async () => {
        serverATMock.getOpenPositions.mockReturnValue([{ userId: 42, symbol: 'BTCUSDT', side: 'LONG', qty: 0.01 }]);
        exchangeOpsMock.getPositions.mockResolvedValue([{ symbol: 'BTCUSDT', side: 'SHORT', qty: 0.01 }]);
        const result = await dc.checkUser(42);
        expect(result.driftDetected).toBe(true);
        expect(result.diff.exchangeOnly.length).toBe(1);
        expect(result.diff.dbOnly.length).toBe(1);
    });
});
