'use strict';
// [b495] Drift — ce se intampla DUPA oprirea pe cont (sesiunea separata ceruta de operator, 5 dec 2026):
//  (2) dezarmare automata dupa 3 verificari curate la rand, DOAR daca oprirea a pus-o drift-ul;
//  (3) „Resume entries" din aplicatie: merge doar daca o verificare facuta ACUM e curata;
//  (1) alarma de drift poarta si ce a vazut reconcilierea ultima data (diagnostic).
const path = require('path');

let _halt = { active: false, reason: null, ts: null };
const serverATMock = {
    getOpenPositions: jest.fn(() => []),
    setGlobalHalt: jest.fn(),
    setUserHalt: jest.fn((uid, active, reason) => { _halt = { active: !!active, reason, ts: Date.now() }; }),
    getUserHaltState: jest.fn(() => _halt),
    getReconSnapshot: jest.fn(() => ({ binance: { ts: 1, held: 0, tracked: 1, outcome: 'skip_empty' } })),
};
const exchangeOpsMock = { getPositions: jest.fn(() => Promise.resolve([])) };
const auditLogMock = jest.fn();
const dbMock = { prepare: jest.fn(() => ({ all: () => [] })) };
const telegramMock = { sendToUser: jest.fn(() => Promise.resolve()) };
const credentialStoreMock = {
    getExchangeCreds: jest.fn(() => ({ exchange: 'binance', mode: 'live' })),
    getExchangeCredsFor: jest.fn((uid, exchange) => ({ exchange, mode: 'live' })),
};
const POS = { userId: 1, symbol: 'BTCUSDT', side: 'SHORT', qty: 0.01, exchange: 'binance', mode: 'live' };

describe('[b495] drift recovery', () => {
    let dc;
    beforeEach(() => {
        jest.resetModules();
        _halt = { active: false, reason: null, ts: null };
        Object.values(serverATMock).forEach(f => f.mockClear && f.mockClear());
        serverATMock.getOpenPositions.mockReturnValue([]);
        exchangeOpsMock.getPositions.mockReset().mockResolvedValue([]);
        auditLogMock.mockReset();
        jest.doMock(path.resolve(__dirname, '../../server/services/serverAT'), () => serverATMock);
        jest.doMock(path.resolve(__dirname, '../../server/services/exchangeOps'), () => exchangeOpsMock);
        jest.doMock(path.resolve(__dirname, '../../server/services/database'), () => ({ db: dbMock, auditLog: auditLogMock }));
        jest.doMock(path.resolve(__dirname, '../../server/services/telegram'), () => telegramMock);
        jest.doMock(path.resolve(__dirname, '../../server/services/credentialStore'), () => credentialStoreMock);
        dc = require('../../server/services/driftChecker');
        dc._reset();
    });
    afterEach(() => dc.stop());

    async function armDrift() {
        serverATMock.getOpenPositions.mockReturnValue([POS]);   // DB are pozitia, bursa nu → dbOnly
        await dc.checkUser(1); await dc.checkUser(1);
        expect(_halt.active).toBe(true);
        expect(_halt.reason).toMatch(/^DRIFT_DETECTED/);
        serverATMock.getOpenPositions.mockReturnValue([]);      // curatat
    }

    test('a drift halt lifts itself after 3 clean checks in a row (not after 2)', async () => {
        await armDrift();
        await dc.checkUser(1); await dc.checkUser(1);
        expect(_halt.active).toBe(true);
        await dc.checkUser(1);
        expect(_halt.active).toBe(false);
        expect(_halt.reason).toMatch(/^DRIFT_CLEARED/);
    });

    test('a halt that drift did NOT set is never lifted automatically', async () => {
        _halt = { active: true, reason: 'KILL_SWITCH_TELEGRAM', ts: 1 };
        for (let i = 0; i < 5; i++) await dc.checkUser(1);
        expect(_halt.active).toBe(true);
        expect(serverATMock.setUserHalt).not.toHaveBeenCalled();
    });

    test('a drift check with no answer from the exchange does not count as clean', async () => {
        await armDrift();
        exchangeOpsMock.getPositions.mockRejectedValue(new Error('timeout'));
        for (let i = 0; i < 5; i++) await dc.checkUser(1);
        expect(_halt.active).toBe(true);
    });

    test('after an automatic lift, a NEW drift halts the account again', async () => {
        await armDrift();
        for (let i = 0; i < 3; i++) await dc.checkUser(1);
        expect(_halt.active).toBe(false);
        await armDrift();
    });

    test('the drift alarm carries what reconciliation last saw', async () => {
        await armDrift();
        const call = auditLogMock.mock.calls.find(c => c[1] === 'DRIFT_DETECTED_HALT');
        expect(call[2].recon).toEqual({ binance: { ts: 1, held: 0, tracked: 1, outcome: 'skip_empty' } });
    });

    describe('Resume entries (user button)', () => {
        test('clean check now → entries resume', async () => {
            await armDrift();
            const r = await dc.resumeAccount(1);
            expect(r.ok).toBe(true);
            expect(_halt.active).toBe(false);
            expect(_halt.reason).toBe('RESUMED_BY_USER');
        });
        test('still drifting → refused, with what does not match', async () => {
            await armDrift();
            serverATMock.getOpenPositions.mockReturnValue([POS]);
            const r = await dc.resumeAccount(1);
            expect(r.ok).toBe(false);
            expect(r.reason).toBe('drift');
            expect(r.diff.dbOnly[0]).toMatchObject({ symbol: 'BTCUSDT', side: 'SHORT' });
            expect(_halt.active).toBe(true);
        });
        test('exchange not answering → refused, halt kept', async () => {
            await armDrift();
            exchangeOpsMock.getPositions.mockRejectedValue(new Error('timeout'));
            const r = await dc.resumeAccount(1);
            expect(r).toMatchObject({ ok: false, reason: 'no_signal' });
            expect(_halt.active).toBe(true);
        });
        test('a halt NOT set by drift cannot be lifted from the app', async () => {
            _halt = { active: true, reason: 'ADMIN_HOLD', ts: 1 };
            const r = await dc.resumeAccount(1);
            expect(r).toMatchObject({ ok: false, reason: 'not_drift' });
            expect(_halt.active).toBe(true);
            expect(exchangeOpsMock.getPositions).not.toHaveBeenCalled();
        });
        test('nothing to resume → ok, no change', async () => {
            const r = await dc.resumeAccount(1);
            expect(r).toMatchObject({ ok: true, wasActive: false });
            expect(serverATMock.setUserHalt).not.toHaveBeenCalled();
        });
    });
});
