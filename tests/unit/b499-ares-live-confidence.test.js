'use strict';
// [SERVER-ARES 2026-06-07] serverAres orchestration — state seed/migration,
// gating, GO dispatch through serverAT, reservation release on refusal,
// close-hook wallet accounting. All I/O mocked (lesson: mocks MUST mirror
// the real module shape — db.getAresState/saveAresState are MODULE exports).

const _dbStore = new Map();
jest.mock('../../server/services/database', () => ({
    getAresState: (uid) => (_dbStore.has(uid) ? JSON.parse(JSON.stringify(_dbStore.get(uid))) : null),
    saveAresState: (uid, data) => { _dbStore.set(uid, JSON.parse(JSON.stringify(data))); },
    auditLog: () => {},
}));

const _atMock = {
    serverFullyOwnsEntries: jest.fn(() => true),
    getOpenPositions: jest.fn(() => []),
    processBrainDecision: jest.fn(() => ({ seq: 4242 })),
    isKillActive: jest.fn(() => false),
    resolveExecutionEnv: jest.fn(() => ({ env: 'TESTNET' })),
    toggleActive: jest.fn(() => ({ ok: true })), // setAresActive(true) forces AT off via this
};
jest.mock('../../server/services/serverAT', () => _atMock);

const _flags = { SERVER_ARES: true };
jest.mock('../../server/migrationFlags', () => ({
    get SERVER_ARES() { return _flags.SERVER_ARES; },
}));

jest.mock('../../server/services/audit', () => ({ record: () => {} }));

const serverAres = require('../../server/services/serverAres');
// [b499] CONFIDENCE din ARES statea inghetat (70% din 24 iunie): tick() iesea inainte de calcul
// cand ARES e OFF / KILL / nu detine intrarile. Acum confidence + starea se calculeaza la fiecare
// ciclu din piata DOAR pentru afisare (in memorie), fara sa atinga st.lastDecision (stake-ul
// pozitiei deschise se elibereaza din el la inchidere) si fara sa tranzactioneze.
const NY_TS = Date.UTC(2026, 5, 7, 14, 0, 0);
let _nowSpy;
beforeAll(() => { _nowSpy = jest.spyOn(Date, 'now').mockReturnValue(NY_TS); });
afterAll(() => { _nowSpy.mockRestore(); });

const OLD_DEC = { ts: NY_TS - 1e10, shouldTrade: true, side: 'LONG', confidence: 70, stateId: 'FOCUSED', reasons: [], stake: 12, executedSeq: 7 };
const seed = (over) => _dbStore.set(1, Object.assign({
    wallet: { balance: 1000, locked: 0, realizedPnL: 0, fundedTotal: 1000 },
    engine: { tradeHistory: [], consecutiveLoss: 0, consecutiveWin: 0, lastLossTs: 0, lastTradeTs: 0, winRate10: 0, totalTrades: 0, totalWins: 0, totalLosses: 0 },
    mission: { startBalance: 1000, startTs: NY_TS - 86400000 },
    lastDecision: OLD_DEC, realOptIn: false, killSwitch: false, aresActive: false,
    dailyLoss: { day: null, lossUsd: 0, startBalance: 0 },
}, over || {}));
const mctx = (regime, score) => ({ price: 62000, priceTs: 1, regime: { regime, confidence: 70, trendBias: 'neutral' }, confluenceScore: score, atrPct: 1, killActive: false });

beforeEach(() => {
    _dbStore.clear(); _flags.SERVER_ARES = true;
    _atMock.serverFullyOwnsEntries.mockReturnValue(true);
    _atMock.processBrainDecision.mockClear();
    serverAres._resetMarketViewForTest();
});

describe('b499 confidence ARES dupa piata, si cu ARES oprit', () => {
    test('ARES OFF: confidence urmeaza piata, nu ramane 70', () => {
        seed();
        serverAres.tick(1, mctx('TREND_UP', 85));
        const a = serverAres.getPublicState(1).lastDecision.confidence;
        serverAres.tick(1, mctx('RANGE', 30));
        const b = serverAres.getPublicState(1).lastDecision.confidence;
        expect(a).toBe(77); // 50 +15 trend +12 scor
        expect(b).toBe(28); // 50 -10 range -12 scor
    });

    test('vederea de piata e marcata watchOnly, fara GO, cu motivul', () => {
        seed();
        serverAres.tick(1, mctx('TREND_UP', 85));
        const d = serverAres.getPublicState(1).lastDecision;
        expect(d.watchOnly).toBe(true);
        expect(d.shouldTrade).toBe(false);
        expect(d.reasons.join(' ')).toMatch(/ARES is OFF/);
        expect(d.stateId).toBeTruthy();
    });

    test('nu tranzactioneaza si nu atinge lastDecision salvat (stake / executedSeq raman)', () => {
        seed();
        serverAres.tick(1, mctx('TREND_UP', 85));
        expect(_atMock.processBrainDecision).not.toHaveBeenCalled();
        const saved = _dbStore.get(1).lastDecision;
        expect(saved.stake).toBe(12);
        expect(saved.executedSeq).toBe(7);
        expect(saved.confidence).toBe(70);
    });

    test('KILL si lipsa de control al intrarilor: tot se vede piata, motivul e spus', () => {
        seed({ killSwitch: true, aresActive: true });
        serverAres.tick(1, mctx('TREND_UP', 85));
        expect(serverAres.getPublicState(1).lastDecision.reasons.join(' ')).toMatch(/stopped/i);
        _atMock.serverFullyOwnsEntries.mockReturnValue(false);
        seed({ aresActive: true });
        serverAres.tick(1, mctx('RANGE', 30));
        const d = serverAres.getPublicState(1).lastDecision;
        expect(d.confidence).toBe(28);
        expect(_atMock.processBrainDecision).not.toHaveBeenCalled();
    });

    test('fara pret valid nu inventeaza nimic', () => {
        seed();
        serverAres.tick(1, { price: 0 });
        expect(serverAres.getPublicState(1).lastDecision.confidence).toBe(70);
    });
});
