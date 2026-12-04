'use strict';
// [2026-12-04] b470 — jurnal si contoare pe mediu: DEMO / LIVE (bani reali) / TESTNET.
const T = require('../../server/services/tradeEnv');
const BEFORE = T.LIVE_REAL_EPOCH_MS - 1000;
const AFTER = T.LIVE_REAL_EPOCH_MS + 1000;

test('demo is demo, whatever else it says', () => {
    expect(T.classifyTradeEnv({ mode: 'demo', env: 'REAL' }, AFTER)).toBe('DEMO');
    expect(T.classifyTradeEnv({}, AFTER)).toBe('DEMO');
});
test('live with a recorded env follows it', () => {
    expect(T.classifyTradeEnv({ mode: 'live', env: 'REAL' }, BEFORE)).toBe('LIVE');
    expect(T.classifyTradeEnv({ mode: 'live', env: 'TESTNET' }, AFTER)).toBe('TESTNET');
});
test('legacy live rows without env: before the first real account = testnet', () => {
    expect(T.classifyTradeEnv({ mode: 'live' }, BEFORE)).toBe('TESTNET');
    expect(T.classifyTradeEnv({ mode: 'live', env: 'DEMO' }, BEFORE)).toBe('TESTNET');
    expect(T.classifyTradeEnv({ mode: 'live' }, AFTER)).toBe('LIVE');
    expect(T.classifyTradeEnv({ mode: 'live' }, 0)).toBe('TESTNET');
});
test('one-time split: old live counters move to testnet, live restarts at zero', () => {
    const old = { entries: 258, exits: 403, pnl: -2754.97, wins: 131, losses: 215, blocked: 75, errors: 65 };
    const r = T.splitLegacyLiveStats({ liveStats: old });
    expect(r.migrated).toBe(true);
    expect(r.liveStats).toEqual(T.ZERO_LIVE());
    expect(r.testnetStats).toEqual(old);
});
test('split runs only once', () => {
    const live = { ...T.ZERO_LIVE(), entries: 2, pnl: 1.5 };
    const tn = { ...T.ZERO_LIVE(), entries: 258 };
    const r = T.splitLegacyLiveStats({ liveStats: live, testnetStats: tn, liveStatsSplitV1: true });
    expect(r.migrated).toBe(false);
    expect(r.liveStats).toBe(live);
    expect(r.testnetStats).toBe(tn);
});
test('counters go to the environment the trade ran in', () => {
    const us = { liveStats: T.ZERO_LIVE() };
    T.liveBucket(us, 'TESTNET').entries++;
    T.liveBucket(us, 'REAL').entries++;
    T.liveBucket(us, null).entries++;
    expect(us.testnetStats.entries).toBe(1);
    expect(us.liveStats.entries).toBe(2);
});

// [b472] corectia: tranzactiile REALE inchise dupa pornirea contului real revin din TESTNET in LIVE
describe('correctSplitFromClosed', () => {
    const real = { data: { mode: 'live', closePnl: 6.88, closeReason: 'MANUAL_CLIENT', live: { status: 'EXTERNAL' } }, closedAtMs: AFTER };
    test('the real trade moves back to LIVE (adopted position: no entry counted)', () => {
        const tn = { ...T.ZERO_LIVE(), entries: 258, exits: 404, pnl: -2748.09, wins: 132, losses: 215 };
        const r = T.correctSplitFromClosed(T.ZERO_LIVE(), tn, [real]);
        expect(r.liveStats).toMatchObject({ entries: 0, exits: 1, pnl: 6.88, wins: 1, losses: 0 });
        expect(r.testnetStats).toMatchObject({ entries: 258, exits: 403, pnl: -2754.97, wins: 131, losses: 215 });
    });
    test('testnet rows, failed entries and old rows stay where they are', () => {
        const rows = [
            { data: { mode: 'live', env: 'TESTNET', closePnl: 5 }, closedAtMs: AFTER },
            { data: { mode: 'live', closePnl: -3, closeReason: 'ENTRY_FAILED_X' }, closedAtMs: AFTER },
            { data: { mode: 'live', closePnl: 9 }, closedAtMs: BEFORE },
            { data: { mode: 'demo', closePnl: 9 }, closedAtMs: AFTER },
        ];
        const tn = { ...T.ZERO_LIVE(), exits: 10, pnl: 20 };
        const r = T.correctSplitFromClosed(T.ZERO_LIVE(), tn, rows);
        expect(r.moved).toEqual({ entries: 0, exits: 0, pnl: 0, wins: 0, losses: 0 });
        expect(r.testnetStats.exits).toBe(10);
    });
    test('a trade Zeus opened itself counts its entry too', () => {
        const own = { data: { mode: 'live', env: 'REAL', closePnl: -2, live: { status: 'FILLED' } }, closedAtMs: AFTER };
        const r = T.correctSplitFromClosed(T.ZERO_LIVE(), { ...T.ZERO_LIVE(), entries: 5, exits: 5, losses: 5, pnl: -10 }, [own]);
        expect(r.liveStats).toMatchObject({ entries: 1, exits: 1, losses: 1, pnl: -2 });
    });
});
