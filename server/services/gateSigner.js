// Zeus Terminal — Gate.io API v4 signer + sender (b483, 2026-12-04)
//
// Din documentatia oficiala (sectiunea Authentication, citita 4 dec 2026):
//   SIGN = HexEncode(HMAC_SHA512(secret,
//            METHOD + "\n" + /api/v4/path + "\n" + query + "\n" + HexEncode(SHA512(body)) + "\n" + timestamp))
//   antete: KEY, SIGN, Timestamp (Unix in SECUNDE, abatere max 60 s fata de server)
//   query = exact cum pleaca pe fir (fara URL-encode); body = exact sirul JSON trimis.
// Testnet: https://api-testnet.gateapi.io/api/v4 (chei separate de cele reale).
//
// Aceeasi forma ca bybitSigner: buildRequest (pur, testabil) + sendSignedRequest (fetch + circuit breaker).
'use strict';

const crypto = require('crypto');

const API_PREFIX = '/api/v4';

function hashPayload(body) {
    return crypto.createHash('sha512').update(body || '').digest('hex');
}

function _fullPath(path) {
    const p = String(path || '');
    return p.startsWith(API_PREFIX + '/') ? p : API_PREFIX + (p.startsWith('/') ? p : '/' + p);
}

function sign({ secret, method, path, query, body, timestamp }) {
    const s = [String(method).toUpperCase(), _fullPath(path), query || '', hashPayload(body || ''), String(timestamp)].join('\n');
    return crypto.createHmac('sha512', String(secret)).update(s).digest('hex');
}

function canonicalizeQuery(params) {
    if (!params || typeof params !== 'object') return '';
    return Object.keys(params)
        .filter((k) => params[k] !== undefined && params[k] !== null)
        .map((k) => `${k}=${params[k]}`)
        .join('&');
}

function _stripApiPrefix(baseUrl) {
    // baseUrl-ul include deja /api/v4 (ex. https://api.gateio.ws/api/v4); calea semnata il are si ea.
    return String(baseUrl).replace(/\/+$/, '');
}

function buildRequest(method, path, params = {}, creds = {}, options = {}) {
    if (!creds || !creds.apiKey || !creds.apiSecret) throw new Error('gateSigner: creds.apiKey and creds.apiSecret required');
    if (!creds.baseUrl) throw new Error('gateSigner: creds.baseUrl required (refusing to default to production)');
    const M = String(method).toUpperCase();
    const timestamp = Number.isFinite(options.timestamp) ? Math.floor(options.timestamp) : Math.floor(Date.now() / 1000);
    const relPath = _fullPath(path).slice(API_PREFIX.length); // /futures/usdt/...
    let query = '';
    let body;
    if (M === 'GET' || M === 'DELETE') {
        query = canonicalizeQuery(params);
    } else {
        // Gate primeste parametrii unor POST-uri in query (ex. leverage) — options.query ii pune acolo.
        query = canonicalizeQuery(options.query);
        body = params && Object.keys(params).length ? JSON.stringify(params) : '';
    }
    const signature = sign({ secret: creds.apiSecret, method: M, path: relPath, query, body: body || '', timestamp });
    const url = _stripApiPrefix(creds.baseUrl) + relPath + (query ? '?' + query : '');
    const headers = { KEY: creds.apiKey, SIGN: signature, Timestamp: String(timestamp), Accept: 'application/json', 'Content-Type': 'application/json' };
    const out = { method: M, url, headers, query, timestamp };
    if (M === 'POST' || M === 'PUT') out.body = body;
    return out;
}

/** Trimite cererea; intoarce { status, ok, data } — data e JSON-ul Gate (sau { label, message } la eroare). */
function _buildPublic(method, path, params, creds) {
    if (!creds || !creds.baseUrl) throw new Error('gateSigner: creds.baseUrl required (refusing to default to production)');
    const relPath = _fullPath(path).slice(API_PREFIX.length);
    const query = canonicalizeQuery(params);
    return { method: String(method).toUpperCase(), url: _stripApiPrefix(creds.baseUrl) + relPath + (query ? '?' + query : ''), headers: { Accept: 'application/json' } };
}

async function sendSignedRequest(method, path, params = {}, creds = {}, options = {}) {
    // options.public: date publice (ex. detaliile contractului) — fara chei, fara semnatura
    const req = options.public ? _buildPublic(method, path, params, creds) : buildRequest(method, path, params, creds, options);
    try {
        const _ecb = require('./exchangeCircuitBreaker');
        if (!_ecb.canDispatch('gate')) {
            const err = new Error('Gate exchange CB open — paused');
            err.code = 'EXCHANGE_CB_OPEN';
            err.status = 503;
            throw err;
        }
    } catch (e) {
        if (e && e.code === 'EXCHANGE_CB_OPEN') throw e;
    }
    let res;
    try {
        res = await fetch(req.url, {
            method: req.method,
            headers: req.headers,
            body: req.body !== undefined && req.body !== '' ? req.body : undefined,
            signal: AbortSignal.timeout(options.timeoutMs || 10000),
        });
    } catch (fetchErr) {
        try { require('./exchangeCircuitBreaker').recordResponse('gate', 503); } catch (_) {}
        throw fetchErr;
    }
    try { require('./exchangeCircuitBreaker').recordResponse('gate', res.status); } catch (_) {}
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = { label: 'NON_JSON', message: text.slice(0, 200) }; }
    return { status: res.status, ok: res.ok, data };
}

module.exports = { API_PREFIX, hashPayload, sign, canonicalizeQuery, buildRequest, sendSignedRequest };
