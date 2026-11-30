'use strict';
// [2026-11-30] b466 — verificarea cheilor Binance arata $0 pe un cont MULTI-ASSETS (USDC, fara USDT),
// desi serverul de tranzactionare vedea soldul. Verificarea foloseste acum aceeasi citire.
const mockFetch = jest.fn();
const mockGetBalance = jest.fn();
jest.mock('../../server/services/binanceGateway', () => ({ fetch: (...a) => mockFetch(...a) }));
jest.mock('../../server/services/binanceOps', () => ({ getBalance: (...a) => mockGetBalance(...a) }));
jest.mock('../../server/services/database', () => ({ db: { prepare: () => ({ run() {}, get() {}, all() { return [] } }) } }));
jest.mock('../../server/services/positionEvents', () => ({}));
jest.mock('../../server/services/serverAT', () => ({}));
jest.mock('../../server/services/serverBrain', () => ({}));
jest.mock('../../server/services/telegram', () => ({}));
jest.mock('../../server/services/encryption', () => ({ encrypt: (x) => x, decrypt: (x) => x }));
jest.mock('../../server/services/credentialStore', () => ({}));
jest.mock('../../server/services/exchangeOps', () => ({}));
jest.mock('../../server/services/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const router = require('../../server/routes/exchange');
const usdtRows = (avail) => ({ ok: true, json: async () => [{ asset: 'USDT', balance: String(avail), availableBalance: String(avail) }, { asset: 'USDC', balance: '15.6', availableBalance: '0' }] });

beforeEach(() => { mockFetch.mockReset(); mockGetBalance.mockReset(); });

test('multi-assets account: verify reports the account balance, not USDT 0', async () => {
    mockFetch.mockResolvedValue(usdtRows(0));
    mockGetBalance.mockResolvedValue({ walletBalance: '15.61', availableBalance: '15.61', multiAssets: true });
    const r = await router._testBinanceKeys('k', 's', 'live');
    expect(r.availableBalance).toBeCloseTo(15.61, 6);
    expect(r.multiAssets).toBe(true);
});

test('plain USDT account: unchanged, no extra call', async () => {
    mockFetch.mockResolvedValue(usdtRows(250));
    const r = await router._testBinanceKeys('k', 's', 'live');
    expect(r.availableBalance).toBe(250);
    expect(mockGetBalance).not.toHaveBeenCalled();
});

test('fallback failure stays fail-closed at 0', async () => {
    mockFetch.mockResolvedValue(usdtRows(0));
    mockGetBalance.mockRejectedValue(new Error('net'));
    const r = await router._testBinanceKeys('k', 's', 'live');
    expect(r.availableBalance).toBe(0);
    expect(r.multiAssets).toBeUndefined();
});

test('testnet keeps the USDT-only behaviour', async () => {
    mockFetch.mockResolvedValue(usdtRows(0));
    await router._testBinanceKeys('k', 's', 'testnet');
    expect(mockGetBalance).not.toHaveBeenCalled();
});
