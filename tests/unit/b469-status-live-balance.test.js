'use strict';
// [2026-11-30] b469 — panoul Multiexchange arata soldul real si dupa refresh, din cache-ul serverului.
const mockAccounts = [
    { exchange: 'binance', mode: 'live', status: 'verified', is_active: 1, api_key_encrypted: 'k', last_verified_at: 'x' },
    { exchange: 'bybit', mode: 'testnet', status: 'verified', is_active: 0, api_key_encrypted: 'k', last_verified_at: 'x' },
];
let mockBal = 15.61;
jest.mock('../../server/services/database', () => ({ db: { prepare: () => ({ run() {}, get() {}, all() { return [] } }) }, getConnectedExchanges: () => mockAccounts }));
jest.mock('../../server/services/serverAT', () => ({ getLiveBalanceRef: () => mockBal }));
jest.mock('../../server/services/positionEvents', () => ({}));
jest.mock('../../server/services/serverBrain', () => ({}));
jest.mock('../../server/services/telegram', () => ({}));
jest.mock('../../server/services/encryption', () => ({ encrypt: (x) => x, decrypt: (x) => x }));
jest.mock('../../server/services/credentialStore', () => ({}));
jest.mock('../../server/services/exchangeOps', () => ({}));
jest.mock('../../server/services/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const router = require('../../server/routes/exchange');
function call() {
    const layer = router.stack.find((l) => l.route && l.route.path === '/status' && l.route.methods.get);
    let body = null;
    layer.route.stack[0].handle({ user: { id: 1 } }, { json: (b) => { body = b; }, status() { return this; } });
    return body;
}

test('active live account carries the cached balance', () => {
    const b = call();
    expect(b.accounts[0].balance).toBeCloseTo(15.61, 6);
    expect(b.accounts[1].balance).toBeUndefined();
});
test('no cached balance -> field absent (panel shows what it did before)', () => {
    mockBal = null;
    expect(call().accounts[0].balance).toBeUndefined();
});
