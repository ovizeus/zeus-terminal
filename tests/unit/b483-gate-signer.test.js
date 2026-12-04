'use strict';
// [b483 2026-12-04] Gate.io API v4 — semnarea (din documentatia oficiala, sectiunea Authentication):
//   SIGN = HexEncode(HMAC_SHA512(secret, METHOD\n/api/v4/path\nquery\nHexEncode(SHA512(body))\ntimestamp))
//   antete: KEY, SIGN, Timestamp (secunde)
const crypto = require('crypto');
const gs = require('../../server/services/gateSigner');

const EMPTY_SHA512 = 'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e';

describe('gateSigner', () => {
  test('hashes an empty payload exactly like the docs example', () => {
    expect(gs.hashPayload('')).toBe(EMPTY_SHA512);
  });

  test('signs METHOD, /api/v4 path, raw query, payload hash and seconds timestamp, joined by newlines', () => {
    const secret = 'sec';
    const body = '{"contract":"BTC_USDT","size":"1"}';
    const want = crypto.createHmac('sha512', secret)
      .update(['POST', '/api/v4/futures/usdt/orders', '', crypto.createHash('sha512').update(body).digest('hex'), '1700000000'].join('\n'))
      .digest('hex');
    expect(gs.sign({ secret, method: 'post', path: '/futures/usdt/orders', query: '', body, timestamp: 1700000000 })).toBe(want);
  });

  test('the path always carries the /api/v4 prefix exactly once', () => {
    const a = gs.sign({ secret: 's', method: 'GET', path: '/futures/usdt/accounts', query: '', body: '', timestamp: 1 });
    const b = gs.sign({ secret: 's', method: 'GET', path: '/api/v4/futures/usdt/accounts', query: '', body: '', timestamp: 1 });
    expect(a).toBe(b);
  });

  test('builds the request: query in URL and signature, body only for POST/PUT, KEY/SIGN/Timestamp headers', () => {
    const r = gs.buildRequest('GET', '/futures/usdt/positions', { holding: true }, { apiKey: 'k', apiSecret: 's', baseUrl: 'https://api.gateio.ws/api/v4' }, { timestamp: 1700000000 });
    expect(r.url).toBe('https://api.gateio.ws/api/v4/futures/usdt/positions?holding=true');
    expect(r.headers.KEY).toBe('k');
    expect(r.headers.Timestamp).toBe('1700000000');
    expect(r.headers.SIGN).toBe(gs.sign({ secret: 's', method: 'GET', path: '/futures/usdt/positions', query: 'holding=true', body: '', timestamp: 1700000000 }));
    expect(r.body).toBeUndefined();
    const p = gs.buildRequest('POST', '/futures/usdt/orders', { contract: 'BTC_USDT', size: '1' }, { apiKey: 'k', apiSecret: 's', baseUrl: 'https://api.gateio.ws/api/v4' }, { timestamp: 1700000000 });
    expect(p.url).toBe('https://api.gateio.ws/api/v4/futures/usdt/orders');
    expect(JSON.parse(p.body)).toEqual({ contract: 'BTC_USDT', size: '1' });
    expect(p.headers.SIGN).toBe(gs.sign({ secret: 's', method: 'POST', path: '/futures/usdt/orders', query: '', body: p.body, timestamp: 1700000000 }));
  });

  test('refuses without keys or base URL (never defaults to production)', () => {
    expect(() => gs.buildRequest('GET', '/x', {}, { apiKey: 'k', apiSecret: 's' })).toThrow(/baseUrl/);
    expect(() => gs.buildRequest('GET', '/x', {}, { baseUrl: 'u' })).toThrow(/apiKey/);
  });

  test('timestamp defaults to whole seconds', () => {
    const r = gs.buildRequest('GET', '/x', {}, { apiKey: 'k', apiSecret: 's', baseUrl: 'u' });
    expect(r.headers.Timestamp).toMatch(/^\d{10}$/);
  });
});
