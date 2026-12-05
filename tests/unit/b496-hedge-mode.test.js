'use strict';
// [b496] Pe 30 nov inchiderea unei pozitii a fost refuzata de 4 ori de Binance cu -4061
// „Order's position side does not match user's setting": contul era pe HEDGE, iar Zeus trimite
// ordinele doar in forma ONE-WAY (fara positionSide, cu reduceOnly). Acum semnatarul invata modul
// contului din raspuns si retrimite O DATA in forma corecta (pentru TOATE ordinele, din orice loc).
const path = require('path');

function resp(status, data) {
  return { ok: status >= 200 && status < 300, status, statusText: String(status), headers: { get: () => null },
    json: async () => data, text: async () => JSON.stringify(data) };
}
const ONE_WAY_ERR = { code: -4061, msg: "Order's position side does not match user's setting." };

describe('[b496] Binance hedge / one-way position mode', () => {
  let signer, sent;
  const creds = () => ({ apiKey: 'k' + Math.random(), apiSecret: 's', baseUrl: 'https://testnet.binancefuture.com', userId: 7 });
  const bodyOf = (call) => Object.fromEntries(new URLSearchParams(call[1].body || ''));

  beforeEach(() => {
    jest.resetModules();
    sent = [];
    global.fetch = jest.fn(async (url, opts) => { sent.push([url, opts]); return global.__next.shift() || resp(200, { orderId: 1, status: 'FILLED' }); });
    signer = require(path.resolve(__dirname, '../../server/services/binanceSigner'));
  });

  test('HEDGE account: a close is resent with positionSide and without reduceOnly', async () => {
    global.__next = [resp(400, ONE_WAY_ERR), resp(200, { orderId: 9, status: 'FILLED' })];
    const c = creds();
    const r = await signer.sendSignedRequest('POST', '/fapi/v1/order', { symbol: 'BTCUSDT', side: 'BUY', type: 'MARKET', quantity: '0.01', reduceOnly: 'true' }, c);
    expect(r.orderId).toBe(9);
    expect(sent.length).toBe(2);
    const b2 = bodyOf(sent[1]);
    expect(b2.positionSide).toBe('SHORT');        // BUY inchide un SHORT
    expect(b2.reduceOnly).toBeUndefined();
  });

  test('once learned, the next order goes out in hedge form directly (no second failure)', async () => {
    const c = creds();
    global.__next = [resp(400, ONE_WAY_ERR), resp(200, { orderId: 1 })];
    await signer.sendSignedRequest('POST', '/fapi/v1/order', { symbol: 'BTCUSDT', side: 'SELL', type: 'MARKET', quantity: '0.01', reduceOnly: 'true' }, c);
    global.__next = [resp(200, { orderId: 2 })];
    await signer.sendSignedRequest('POST', '/fapi/v1/order', { symbol: 'ETHUSDT', side: 'BUY', type: 'MARKET', quantity: '1' }, c);
    expect(sent.length).toBe(3);
    expect(bodyOf(sent[2]).positionSide).toBe('LONG'); // intrare BUY = deschide LONG
  });

  test('protection orders (algo) get the same treatment; closePosition stays', async () => {
    global.__next = [resp(400, ONE_WAY_ERR), resp(200, { algoId: 5 })];
    await signer.sendSignedRequest('POST', '/fapi/v1/algoOrder', { algoType: 'CONDITIONAL', symbol: 'BTCUSDT', side: 'SELL', type: 'STOP_MARKET', triggerPrice: '1', closePosition: 'true' }, creds());
    const b2 = bodyOf(sent[1]);
    expect(b2.positionSide).toBe('LONG');
    expect(b2.closePosition).toBe('true');
  });

  test('account switched back to ONE-WAY: the learned mode flips back', async () => {
    const c = creds();
    global.__next = [resp(400, ONE_WAY_ERR), resp(200, { orderId: 1 })];
    await signer.sendSignedRequest('POST', '/fapi/v1/order', { symbol: 'BTCUSDT', side: 'SELL', type: 'MARKET', quantity: '1', reduceOnly: 'true' }, c);
    global.__next = [resp(400, ONE_WAY_ERR), resp(200, { orderId: 2 })];   // acum contul e iar one-way
    const r = await signer.sendSignedRequest('POST', '/fapi/v1/order', { symbol: 'BTCUSDT', side: 'SELL', type: 'MARKET', quantity: '1', reduceOnly: 'true' }, c);
    expect(r.orderId).toBe(2);
    const b = bodyOf(sent[3]);
    expect(b.positionSide).toBeUndefined();
    expect(b.reduceOnly).toBe('true');
  });

  test('ONE-WAY account (normal case): exactly one request, body untouched', async () => {
    global.__next = [resp(200, { orderId: 3 })];
    await signer.sendSignedRequest('POST', '/fapi/v1/order', { symbol: 'BTCUSDT', side: 'SELL', type: 'MARKET', quantity: '1', reduceOnly: 'true' }, creds());
    expect(sent.length).toBe(1);
    expect(bodyOf(sent[0]).positionSide).toBeUndefined();
  });

  test('other errors are NOT retried in another form', async () => {
    global.__next = [resp(400, { code: -2019, msg: 'Margin is insufficient.' })];
    await expect(signer.sendSignedRequest('POST', '/fapi/v1/order', { symbol: 'BTCUSDT', side: 'BUY', type: 'MARKET', quantity: '1' }, creds())).rejects.toThrow(/insufficient/);
    expect(sent.length).toBe(1);
  });

  test('a hedge retry that also fails throws the real error, no loop', async () => {
    global.__next = [resp(400, ONE_WAY_ERR), resp(400, ONE_WAY_ERR)];
    await expect(signer.sendSignedRequest('POST', '/fapi/v1/order', { symbol: 'BTCUSDT', side: 'BUY', type: 'MARKET', quantity: '1', reduceOnly: 'true' }, creds())).rejects.toThrow(/position side/);
    expect(sent.length).toBe(2);
  });
});
