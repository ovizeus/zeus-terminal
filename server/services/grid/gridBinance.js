'use strict';
// ════════════════════════════════════════════════════════════════════════════
// [b514] ZEUS GRID — adaptorul catre Binance USDⓈ-M (TESTNET / LIVE).
// Subtire si fara logica: tot ce decide sta in gridReal.js (testat pe o bursa falsa).
// Toate ordinele grid-ului poarta prefixul `zg_` (clientOrderId / clientAlgoId):
//   - orderSweeper anuleaza la boot doar sl_/tp_/resl_/AT_ → ale grid-ului raman;
//   - reconcilierea AT cauta SAT_ → nu le ia drept ale ei.
// Cererile trec prin semnatarul comun (binanceSigner: limita de rata, HEDGE -4061, banuri).
// ════════════════════════════════════════════════════════════════════════════
const { sendSignedRequest } = require('../binanceSigner');

function credsFor(uid) {
    try { return require('../credentialStore').getExchangeCreds(uid); } catch (_) { return null; }
}

/** {tick, step, minNotional} din cache-ul exchangeInfo (reimprospatat periodic), sau null. */
function filters(symbol) {
    try {
        const f = require('../exchangeInfo').getFilters(symbol);
        if (!f || !f.stepSize || !f.tickSize) return null;
        return { tick: Number(f.tickSize), step: Number(f.stepSize), minNotional: Number(f.minNotional) || 5 };
    } catch (_) { return null; }
}

async function balance(creds) {
    const rows = await sendSignedRequest('GET', '/fapi/v2/balance', { recvWindow: 5000 }, creds);
    const u = Array.isArray(rows) ? rows.find((r) => r.asset === 'USDT') : null;
    return u ? Number(u.availableBalance) || 0 : 0;
}

/** Pozitia neta (One-way) pe moneda: {amt} cu semn (+ long, − short). */
async function position(creds, symbol) {
    const rows = await sendSignedRequest('GET', '/fapi/v2/positionRisk', { symbol, recvWindow: 5000 }, creds);
    let amt = 0;
    if (Array.isArray(rows)) for (const r of rows) if (r.symbol === symbol) amt += Number(r.positionAmt) || 0;
    return { amt };
}

async function openOrders(creds, symbol) {
    const rows = await sendSignedRequest('GET', '/fapi/v1/openOrders', { symbol, recvWindow: 5000 }, creds);
    return Array.isArray(rows) ? rows : [];
}

async function query(creds, symbol, orderId) {
    try {
        const r = await sendSignedRequest('GET', '/fapi/v1/order', { symbol, orderId, recvWindow: 5000 }, creds);
        return r && r.status ? { status: r.status, avgPrice: r.avgPrice, executedQty: r.executedQty, updateTime: r.updateTime } : null;
    } catch (_) { return null; }
}

/** Marja CROSS (Multi-Assets in RO → doar Cross) + levierul cerut. */
async function prepare(uid, creds, symbol, leverage) {
    const exchangeOps = require('../exchangeOps');
    const m = await exchangeOps.setMarginType(uid, { symbol });
    if (m && m.ok === false) throw new Error('margin type: ' + (m.error || 'refused'));
    const l = await exchangeOps.setLeverage(uid, { symbol, leverage });
    if (l && l.ok === false) throw new Error('leverage: ' + (l.error || 'refused'));
}

async function limit(creds, o) {
    const body = { symbol: o.symbol, side: o.side, type: 'LIMIT', timeInForce: 'GTC', quantity: String(o.qty), price: String(o.price), newClientOrderId: o.cid, recvWindow: 5000 };
    if (o.reduceOnly) body.reduceOnly = 'true';
    const r = await sendSignedRequest('POST', '/fapi/v1/order', body, creds);
    return { orderId: String(r.orderId) };
}

async function market(creds, o) {
    const body = { symbol: o.symbol, side: o.side, type: 'MARKET', quantity: String(o.qty), newClientOrderId: o.cid, newOrderRespType: 'RESULT', recvWindow: 5000 };
    if (o.reduceOnly) body.reduceOnly = 'true';
    const r = await sendSignedRequest('POST', '/fapi/v1/order', body, creds);
    return { avgPrice: Number(r.avgPrice) || 0, executedQty: Number(r.executedQty) || 0 };
}

/** Ordin conditionat pe bursa care inchide TOATA pozitia (closePosition), declansat pe MARK_PRICE. */
async function trigger(creds, o) {
    const body = {
        algoType: 'CONDITIONAL', symbol: o.symbol, side: o.side, type: o.type,
        triggerPrice: String(o.price), workingType: 'MARK_PRICE', closePosition: 'true',
        clientAlgoId: String(o.cid).slice(0, 36), recvWindow: 5000,
    };
    const r = await sendSignedRequest('POST', '/fapi/v1/algoOrder', body, creds);
    const id = r && (r.algoId != null ? r.algoId : r.orderId);
    if (id == null) throw new Error('no algoId in answer');
    return { algoId: String(id) };
}

async function cancelAlgo(creds, symbol, algoId) {
    try { await sendSignedRequest('DELETE', '/fapi/v1/algoOrder', { symbol, algoId, recvWindow: 5000 }, creds); } catch (_) { /* deja declansat/anulat */ }
}

async function cancelOrder(creds, symbol, orderId) {
    await sendSignedRequest('DELETE', '/fapi/v1/order', { symbol, orderId, recvWindow: 5000 }, creds);
}

/** Anuleaza TOATE ordinele obisnuite de pe moneda (grid-ul detine moneda; ordinele conditionate raman). */
async function cancelAll(creds, symbol) {
    await sendSignedRequest('DELETE', '/fapi/v1/allOpenOrders', { symbol, recvWindow: 5000 }, creds);
}

module.exports = { credsFor, filters, balance, position, openOrders, query, prepare, limit, market, trigger, cancelAlgo, cancelAll, cancelOrder };
