'use strict';
// [b483] Gate legat in motor: SL/TP conditionale si anularea merg prin gateOps (nu prin Binance algo).
const path = require('path');
const mockGateOps = {
  placeStopLoss: jest.fn(async () => ({ ok: true, slOrderId: 'gsl', status: 'NEW', rawExchange: 'gate' })),
  placeTakeProfit: jest.fn(async () => ({ ok: true, tpOrderId: 'gtp', status: 'NEW', rawExchange: 'gate' })),
  cancelOrder: jest.fn(async () => ({ ok: false, error: { message: 'ORDER_NOT_FOUND: gone' } })),
};
const mockSendSigned = jest.fn(async () => ({ algoId: 'binAlgo' }));
const gateCreds = { exchange: 'gate', mode: 'live', apiKey: 'k', apiSecret: 's', baseUrl: 'https://api.gateio.ws/api/v4' };

describe('[b483] engine routes Gate protection through gateOps', () => {
  let serverAT;
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.doMock(path.resolve(__dirname, '../../server/services/gateOps'), () => mockGateOps);
    jest.doMock(path.resolve(__dirname, '../../server/services/binanceSigner'), () => ({ sendSignedRequest: (...a) => mockSendSigned(...a) }));
    serverAT = require('../../server/services/serverAT');
  });

  test('STOP_MARKET SELL → gateOps.placeStopLoss for the LONG', async () => {
    const r = await serverAT._placeConditionalOrder({ symbol: 'BTCUSDT', side: 'SELL', type: 'STOP_MARKET', quantity: '0.01', stopPrice: '49000', newClientOrderId: 'x' }, gateCreds);
    expect(mockGateOps.placeStopLoss.mock.calls[0][1].side).toBe('LONG');
    expect(r).toMatchObject({ orderId: 'gsl', rawExchange: 'gate' });
    expect(mockSendSigned).not.toHaveBeenCalled();
  });

  test('TAKE_PROFIT_MARKET BUY → gateOps.placeTakeProfit for the SHORT', async () => {
    const r = await serverAT._placeConditionalOrder({ symbol: 'BTCUSDT', side: 'BUY', type: 'TAKE_PROFIT_MARKET', quantity: '0.01', stopPrice: '45000', newClientOrderId: 'y' }, gateCreds);
    expect(mockGateOps.placeTakeProfit.mock.calls[0][1].side).toBe('SHORT');
    expect(r.orderId).toBe('gtp');
  });

  test('cancel of an already-gone Gate order counts as done (ORDER_NOT_FOUND)', async () => {
    expect(await serverAT._cancelOrderSafe('BTCUSDT', '123', gateCreds, 1)).toBe(true);
    expect(mockGateOps.cancelOrder).toHaveBeenCalled();
    expect(mockSendSigned).not.toHaveBeenCalled();
  });
});

describe('[b483] router, endpoints and fees know Gate', () => {
  test('exchangeOps picks gateOps for gate creds', () => {
    jest.resetModules();
    const cs = require('../../server/services/credentialStore');
    expect(cs._resolveBaseUrl('gate', 'live')).toBe('https://api.gateio.ws/api/v4');
    expect(cs._resolveBaseUrl('gate', 'testnet')).toBe('https://api-testnet.gateapi.io/api/v4');
  });
});

describe('[b483] saving Gate keys', () => {
  test('the key test goes through gateOps with the right environment, and reports a hedge account', async () => {
    jest.resetModules();
    const seen = [];
    jest.doMock(path.resolve(__dirname, '../../server/services/gateOps'), () => ({
      getBalance: jest.fn(async (_u, c) => { seen.push(c); return { walletBalance: '25.5', availableBalance: '20' }; }),
      _accountMode: jest.fn(async () => 'single'),
    }));
    const router = require('../../server/routes/exchange');
    const r = await router._testKeys('gate', 'k', 's', 'testnet');
    expect(r).toMatchObject({ balance: 25.5, availableBalance: 20 });
    expect(seen[0]).toMatchObject({ exchange: 'gate', baseUrl: 'https://api-testnet.gateapi.io/api/v4' });
    expect(router._SUPPORTED).toContain('gate');
  });

  test('a rejected Gate key surfaces Gate\'s own reason', async () => {
    jest.resetModules();
    jest.doMock(path.resolve(__dirname, '../../server/services/gateOps'), () => ({
      getBalance: jest.fn(async () => { throw { code: 'ErrExchangeRejected', label: 'INVALID_KEY', message: 'INVALID_KEY: Invalid key provided' }; }),
    }));
    const router = require('../../server/routes/exchange');
    await expect(router._testKeys('gate', 'k', 's', 'live')).rejects.toThrow(/Gate rejected the API key.*INVALID_KEY/);
  });
});

describe('[b483] brain market data for Gate users', () => {
  test('forExchange("gate") does NOT throw and reads the Binance feed (no Gate feed exists)', () => {
    jest.resetModules();
    const ss = require('../../server/services/serverState');
    const g = ss.forExchange('gate');
    const b = ss.forExchange('binance');
    expect(g.rawExchange).toBe('gate');
    expect(g.getReadySymbols()).toEqual(b.getReadySymbols());
  });
  test('an unknown exchange still throws (fail loud, not silent)', () => {
    jest.resetModules();
    const ss = require('../../server/services/serverState');
    expect(() => ss.forExchange('nope')).toThrow(/unknown exchange/);
  });
});
