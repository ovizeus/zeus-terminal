'use strict';

/**
 * gateOps — Gate.io API v4, futures USDT perpetue (b483, 2026-12-04).
 * Aceeasi interfata ca bybitOps / binanceOps (exchangeOps le alege dupa creds.exchange).
 *
 * Diferente fata de Bybit, toate din documentatia oficiala + SDK-ul gateapi-nodejs:
 *  - Simbolul e BTC_USDT (nu BTCUSDT).
 *  - MARIMEA E IN CONTRACTE, nu in monede: contracte = monede / quanto_multiplier (BTC_USDT: 0.0001).
 *    Semnul da directia: pozitiv = cumpara (LONG), negativ = vinde (SHORT). Aici e riscul mare:
 *    o conversie gresita deschide o pozitie de 10x / 10000x. Tot ce iese spre Gate trece prin
 *    _toContracts, iar tot ce vine de la Gate prin _toCoins — si amandoua sunt testate.
 *  - Ordin la piata = price "0" + tif "ioc".
 *  - SL/TP = ordine declansate de pret (POST /futures/usdt/price_orders), separate de pozitie:
 *      initial { contract, size: 0, price: "0", close: true, tif: "ioc", reduce_only: true }
 *      trigger { strategy_type: 0, price_type: 1 (mark), price, rule: 1 (>=) | 2 (<=) }
 *      order_type: close-long-position | close-short-position (inchide TOATA pozitia)
 *    LONG: SL rule 2 (pretul coboara), TP rule 1. SHORT: SL rule 1, TP rule 2.
 *  - Inchiderea intregii pozitii in modul single: size 0 + close true (nu trebuie sa stim cantitatea).
 *  - Levier: POST /futures/usdt/positions/{c}/leverage?leverage=N (in QUERY, nu in corp).
 *  - Erorile vin ca { label, message } cu status HTTP non-2xx.
 */

const { db } = require('./database');
const gateSigner = require('./gateSigner');
const orderLock = require('./orderLock');
const positionStateMachine = require('./positionStateMachine');
const positionEvents = require('./positionEvents');
const canonicalErrors = require('./canonicalErrors');
const { resolveProvenance } = require('./positionProvenance');

const SETTLE = 'usdt';
const LOCK_TIMEOUT_MS = 10_000;
const SL_RETRIES = 3;
const SL_BACKOFFS_MS = [200, 1000, 3000];
const EMERGENCY_RETRIES = 3;
const EMERGENCY_BACKOFFS_MS = [100, 500, 2000];
const CONTRACT_TTL_MS = 60 * 60 * 1000;

// ── teste: raspunsuri sintetice, ca la bybitOps ──
const _syntheticQueue = [];
let _lastDispatch = null;
function _enqueueSynthetic(resp) { _syntheticQueue.push(resp); }
function _resetSyntheticQueue() { _syntheticQueue.length = 0; _contractCache.clear(); _lastDispatch = null; }
function _getLastDispatch() { return _lastDispatch; }

/** Intoarce { status, ok, data }. */
async function _dispatch(method, path, params, creds, options) {
    _lastDispatch = { method, path, params, options };
    if (_syntheticQueue.length > 0) return _syntheticQueue.shift();
    return gateSigner.sendSignedRequest(method, path, params || {}, creds, options || {});
}

function _err(resp, fallback) {
    const d = resp && resp.data;
    const label = (d && d.label) || 'UNKNOWN';
    const message = (d && d.message) || fallback || 'Gate request failed';
    const e = canonicalErrors.create('ErrExchangeRejected', `${label}: ${message}`);
    e.label = label;
    e.httpStatus = resp && resp.status;
    return e;
}

// ── simboluri ──
function toGateContract(symbol) {
    const s = String(symbol || '').toUpperCase();
    if (s.includes('_')) return s;
    if (s.endsWith('USDT')) return s.slice(0, -4) + '_USDT';
    throw canonicalErrors.create('ErrInvalidParams', `gate: unsupported symbol ${symbol}`);
}
function fromGateContract(contract) {
    return String(contract || '').replace('_', '');
}

// ── contractul: multiplicator + minime (public, fara chei; cache 1 h per baza URL) ──
const _contractCache = new Map();
async function getContractInfo(symbol, creds) {
    const contract = toGateContract(symbol);
    const key = `${(creds && creds.baseUrl) || ''}|${contract}`;
    const hit = _contractCache.get(key);
    if (hit && Date.now() - hit.at < CONTRACT_TTL_MS) return hit.info;
    const resp = await _dispatch('GET', `/futures/${SETTLE}/contracts/${contract}`, {}, creds, { public: true });
    if (!resp || !resp.ok || !resp.data) throw _err(resp, `contract ${contract} unavailable`);
    const c = resp.data;
    const multiplier = Number(c.quanto_multiplier);
    if (!(multiplier > 0)) throw canonicalErrors.create('ErrExchangeQuery', `gate: bad quanto_multiplier for ${contract}`);
    const info = {
        contract,
        multiplier,
        sizeMin: Number(c.order_size_min) > 0 ? Number(c.order_size_min) : 1,
        sizeMax: Number(c.order_size_max) > 0 ? Number(c.order_size_max) : Infinity,
        priceRound: String(c.order_price_round || ''),
        leverageMax: Number(c.leverage_max) || null,
        enableDecimal: c.enable_decimal === true,
    };
    _contractCache.set(key, { at: Date.now(), info });
    return info;
}

/** Monede → contracte INTREGI, rotunjit IN JOS (niciodata mai mult decat s-a cerut). */
function _toContracts(coinQty, info) {
    const q = Number(coinQty);
    if (!(q > 0)) throw canonicalErrors.create('ErrInvalidParams', `gate: qty must be > 0 (got ${coinQty})`);
    // epsilon: 0.003 / 0.0001 = 29.999999999999996 trebuie sa fie 30, nu 29
    const n = Math.floor(q / info.multiplier + 1e-9);
    if (n < info.sizeMin) {
        throw canonicalErrors.create('ErrInvalidParams', `gate: ${coinQty} is below the minimum of ${info.sizeMin} contract(s) (${info.sizeMin * info.multiplier} coins) for ${info.contract}`);
    }
    if (n > info.sizeMax) {
        throw canonicalErrors.create('ErrInvalidParams', `gate: ${n} contracts exceeds the maximum ${info.sizeMax} for ${info.contract}`);
    }
    return n;
}
function _toCoins(contracts, info) {
    // rotunjire la 12 zecimale ca sa nu iasa 0.30000000000000004
    return Number((Math.abs(Number(contracts)) * info.multiplier).toFixed(12));
}
function _signedSize(side, contracts) {
    return String(side === 'LONG' ? contracts : -contracts);
}

/** Pretul trigger rotunjit la pasul contractului (Gate refuza altfel). */
function _roundPrice(price, info) {
    const p = Number(price);
    const step = Number(info && info.priceRound);
    if (!(step > 0)) return String(p);
    const dec = (String(info.priceRound).split('.')[1] || '').length;
    return (Math.round(p / step) * step).toFixed(dec);
}

function _clientText(prefix, decisionKey) {
    // text: „t-" + max 28 caractere din [0-9A-Za-z_.-]
    const clean = String(decisionKey || Date.now()).replace(/[^0-9A-Za-z_.-]/g, '').slice(-24);
    return `t-${prefix}${clean}`.slice(0, 30);
}

function _priceOrderBody(info, side, kind, triggerPrice) {
    // kind: 'SL' | 'TP'. LONG SL coboara (rule 2), LONG TP urca (rule 1); SHORT invers.
    const falling = (side === 'LONG') === (kind === 'SL');
    return {
        initial: { contract: info.contract, size: 0, price: '0', close: true, tif: 'ioc', reduce_only: true },
        trigger: { strategy_type: 0, price_type: 1, price: _roundPrice(triggerPrice, info), rule: falling ? 2 : 1 },
        order_type: side === 'LONG' ? 'close-long-position' : 'close-short-position',
    };
}

async function _placePriceOrder(info, side, kind, triggerPrice, creds) {
    const resp = await _dispatch('POST', `/futures/${SETTLE}/price_orders`, _priceOrderBody(info, side, kind, triggerPrice), creds);
    if (!resp || !resp.ok || !resp.data || resp.data.id == null) return { ok: false, error: _err(resp, `${kind} rejected`) };
    return { ok: true, id: String(resp.data.id) };
}

async function _cancelPriceOrder(id, creds) {
    if (!id) return { ok: true };
    const resp = await _dispatch('DELETE', `/futures/${SETTLE}/price_orders/${id}`, {}, creds);
    // deja declansat / anulat = tot bine (idempotent)
    if (resp && (resp.ok || (resp.data && /NOT_FOUND|FINISHED/i.test(String(resp.data.label || ''))))) return { ok: true };
    return { ok: false, error: _err(resp, 'cancel trigger failed') };
}

/** Inchide toata pozitia la piata (single mode: size 0 + close true). */
async function _marketCloseAll(info, creds, text) {
    return _dispatch('POST', `/futures/${SETTLE}/orders`, { contract: info.contract, size: '0', price: '0', tif: 'ioc', close: true, text }, creds);
}

async function _emergencyClose(uid, params, creds, seq, info) {
    for (let i = 0; i < EMERGENCY_RETRIES; i++) {
        try {
            const resp = await _marketCloseAll(info, creds, _clientText(`em${i}`, params.decisionKey));
            if (resp && resp.ok && resp.data) {
                positionEvents.append({ position_seq: seq, user_id: uid, exchange: 'gate', event_type: 'EMERGENCY_CLOSE_SUCCESS', payload: { attempt: i + 1, orderId: String(resp.data.id) } });
                return { ok: true, attempt: i + 1, orderId: String(resp.data.id) };
            }
        } catch (_) { /* reincearca */ }
        if (i < EMERGENCY_RETRIES - 1) await new Promise((r) => setTimeout(r, EMERGENCY_BACKOFFS_MS[i]));
    }
    positionEvents.append({ position_seq: seq, user_id: uid, exchange: 'gate', event_type: 'EMERGENCY_CLOSE_FAILED', payload: { attempts: EMERGENCY_RETRIES } });
    return { ok: false, attempts: EMERGENCY_RETRIES };
}

function _buildPendingPositionDataGate(params, creds, uid) {
    return {
        symbol: params.symbol, side: params.side, qty: params.qty,
        entryType: params.entryType, sl: params.sl && params.sl.price, tp: params.tp && params.tp.price,
        leverage: params.leverage, decisionKey: params.decisionKey, source: params.source,
        mode: params.mode || (creds && creds.mode),
        ...resolveProvenance(uid, params, creds),
    };
}

async function placeEntry(uid, params, creds) {
    const lockKey = `${uid}|${params.symbol}`;
    const lockAcquired = await orderLock.acquire(lockKey, LOCK_TIMEOUT_MS);
    if (!lockAcquired) return { ok: false, error: canonicalErrors.create('ErrLockTimeout', `lock held >${LOCK_TIMEOUT_MS}ms for ${lockKey}`) };

    let seq = null;
    try {
        // Conversia INAINTE de orice rand in DB sau ordin: o cantitate sub minim nu lasa urme.
        const info = await getContractInfo(params.symbol, creds);
        const contracts = _toContracts(params.qty, info);
        const coinQty = _toCoins(contracts, info);

        const positionData = { ..._buildPendingPositionDataGate(params, creds, uid), qty: String(coinQty), gateContracts: contracts };
        const ins = db.prepare(`INSERT INTO at_positions (data, status, user_id, exchange) VALUES (?, 'PENDING', ?, 'gate')`).run(JSON.stringify(positionData), uid);
        seq = Number(ins.lastInsertRowid);
        positionEvents.append({ position_seq: seq, user_id: uid, exchange: 'gate', event_type: 'CREATED', to_state: 'PENDING', payload: { decisionKey: params.decisionKey, source: params.source, contracts } });

        const entryBody = {
            contract: info.contract,
            size: _signedSize(params.side, contracts),
            price: params.entryType === 'LIMIT' ? _roundPrice(params.entryPrice, info) : '0',
            tif: params.entryType === 'LIMIT' ? 'gtc' : 'ioc',
            text: _clientText('e', params.decisionKey),
        };
        const entryResp = await _dispatch('POST', `/futures/${SETTLE}/orders`, entryBody, creds);
        if (!entryResp || !entryResp.ok || !entryResp.data) {
            const err = _err(entryResp, 'entry rejected');
            positionStateMachine.transition(seq, 'PENDING', 'CANCELLED', { reason: 'ENTRY_REJECTED', err });
            return { ok: false, error: err, seq };
        }
        const o = entryResp.data;
        // IOC partial: cat s-a umplut de fapt = size - left (in contracte)
        const filledContracts = Math.abs(Number(o.size || 0)) - Math.abs(Number(o.left || 0));
        if (params.entryType !== 'LIMIT' && !(filledContracts > 0)) {
            const err = canonicalErrors.create('ErrExchangeRejected', `gate: market entry not filled (finish_as=${o.finish_as || '?'})`);
            positionStateMachine.transition(seq, 'PENDING', 'CANCELLED', { reason: 'ENTRY_NOT_FILLED', err });
            return { ok: false, error: err, seq };
        }
        const filledQty = params.entryType === 'LIMIT' ? coinQty : _toCoins(filledContracts, info);
        positionStateMachine.transition(seq, 'PENDING', 'OPENING', { entryOrderId: String(o.id), fillPrice: o.fill_price });

        let slOrderId = null;
        if (params.sl && params.sl.price) {
            let lastErr = null;
            for (let i = 0; i < SL_RETRIES; i++) {
                try {
                    const r = await _placePriceOrder(info, params.side, 'SL', params.sl.price, creds);
                    if (r.ok) {
                        slOrderId = r.id;
                        positionEvents.append({ position_seq: seq, user_id: uid, exchange: 'gate', event_type: 'SL_PLACED', payload: { slOrderId, attempt: i + 1 } });
                        break;
                    }
                    lastErr = r.error && r.error.message;
                } catch (e) { lastErr = e.message; }
                if (i < SL_RETRIES - 1) await new Promise((r) => setTimeout(r, SL_BACKOFFS_MS[i]));
            }
            if (!slOrderId) {
                positionEvents.append({ position_seq: seq, user_id: uid, exchange: 'gate', event_type: 'SL_RETRY_EXHAUSTED', payload: { error: lastErr } });
                const closeResult = await _emergencyClose(uid, params, creds, seq, info);
                positionStateMachine.transition(seq, 'OPENING', 'EMERGENCY', { reason: 'SL_PLACEMENT_FAILED', closeResult });
                if (!closeResult.ok) {
                    let queueErr = null;
                    try {
                        db.prepare(`INSERT INTO emergency_close_queue (user_id, symbol, exchange, qty, decision_key, created_at) VALUES (?, ?, 'gate', ?, ?, ?)`).run(uid, params.symbol, String(filledQty), params.decisionKey, Date.now());
                    } catch (e) {
                        queueErr = e && e.message ? e.message : String(e);
                        try { require('./logger').error('GATE_OPS', `emergency_close_queue write FAILED uid=${uid} ${params.symbol}: ${queueErr}`); } catch (_) {}
                    }
                    try { require('./serverAT').setGlobalHalt(true, uid, 'EMERGENCY_CLOSE_CATASTROPHIC'); } catch (_) {}
                    try {
                        require('./telegram').alertCritical(uid, `CATASTROPHIC Gate ${params.symbol}: position cannot close. Manual intervention NOW.` + (queueErr ? ` ALSO: retry queue write failed (${queueErr}).` : ''));
                    } catch (_) {}
                    return { ok: false, error: canonicalErrors.create('ErrSlPlacementFailed', 'SL retry exhausted, emergency close FAILED'), catastrophic: true, seq };
                }
                return { ok: false, error: canonicalErrors.create('ErrSlPlacementFailed', 'SL retry exhausted, emergency close succeeded'), seq };
            }
        }

        let tpOrderId = null;
        if (params.tp && params.tp.price) {
            try {
                const r = await _placePriceOrder(info, params.side, 'TP', params.tp.price, creds);
                if (r.ok) {
                    tpOrderId = r.id;
                    positionEvents.append({ position_seq: seq, user_id: uid, exchange: 'gate', event_type: 'TP_PLACED', payload: { tpOrderId } });
                }
            } catch (_) {}
        }

        const updated = { ...positionData, qty: String(filledQty), entryOrderId: String(o.id), slOrderId, tpOrderId, avgFillPrice: o.fill_price };
        db.prepare(`UPDATE at_positions SET data = ? WHERE seq = ?`).run(JSON.stringify(updated), seq);
        positionStateMachine.transition(seq, 'OPENING', 'OPEN', { slOrderId, tpOrderId });

        return {
            ok: true,
            orderId: String(o.id),
            clientOrderId: params.decisionKey,
            status: o.status === 'finished' ? 'FILLED' : 'NEW',
            filledQty: String(filledQty),
            avgFillPrice: o.fill_price,
            slOrderId, tpOrderId,
            ts: Date.now(),
            rawExchange: 'gate',
            seq,
        };
    } catch (e) {
        if (seq == null) return { ok: false, error: e };
        throw e;
    } finally {
        orderLock.release(lockKey);
    }
}

async function _closeWithoutLocalRow(uid, params, creds) {
    const info = await getContractInfo(params.symbol, creds);
    await Promise.all([_cancelPriceOrder(params.slOrderId, creds), _cancelPriceOrder(params.tpOrderId, creds)].map((p) => p.catch(() => {})));
    const resp = await _marketCloseAll(info, creds, _clientText('c', params.decisionKey));
    if (!resp || !resp.ok || !resp.data) {
        const err = _err(resp, 'close rejected (no local row)');
        try { positionEvents.append({ position_seq: params.seq, user_id: uid, exchange: 'gate', event_type: 'CLOSE_ROW_MISSING_REJECTED', payload: { source: params.source, err: { code: err.code, message: err.message } } }); } catch (_) {}
        return { ok: false, error: err, seq: params.seq, rowMissingFallback: true };
    }
    try { positionEvents.append({ position_seq: params.seq, user_id: uid, exchange: 'gate', event_type: 'CLOSED_ROW_MISSING_FALLBACK', payload: { source: params.source, orderId: String(resp.data.id) } }); } catch (_) {}
    return { ok: true, orderId: String(resp.data.id), rawExchange: 'gate', seq: params.seq, ts: Date.now(), rowMissingFallback: true };
}

async function closePosition(uid, params, creds) {
    const lockKey = `${uid}|${params.symbol}`;
    const lockAcquired = await orderLock.acquire(lockKey, LOCK_TIMEOUT_MS);
    if (!lockAcquired) return { ok: false, error: canonicalErrors.create('ErrLockTimeout', `lock held >${LOCK_TIMEOUT_MS}ms`) };
    try {
        const row = db.prepare('SELECT seq, data, status FROM at_positions WHERE seq=? AND user_id=?').get(params.seq, uid);
        if (!row) return await _closeWithoutLocalRow(uid, params, creds);
        if (row.status === 'CLOSED') {
            positionEvents.append({ position_seq: params.seq, user_id: uid, exchange: 'gate', event_type: 'CLOSE_RACE_DETECTED', payload: { source: params.source, reason: 'position already CLOSED (SL race)' } });
            return { ok: true, closedBySL: true, rawExchange: 'gate', seq: params.seq, ts: Date.now() };
        }
        let positionData;
        try { positionData = JSON.parse(row.data); } catch (_) { positionData = {}; }
        if (row.status === 'OPEN') {
            positionStateMachine.transition(params.seq, 'OPEN', 'CLOSING', { decisionKey: params.decisionKey, source: params.source });
        } else if (row.status !== 'CLOSING') {
            throw canonicalErrors.create('ErrNotFound', `unexpected state ${row.status} for close`);
        }
        const info = await getContractInfo(params.symbol, creds);
        if (positionData.slOrderId || positionData.tpOrderId) {
            await Promise.all([_cancelPriceOrder(positionData.slOrderId, creds), _cancelPriceOrder(positionData.tpOrderId, creds)].map((p) => p.catch(() => {})));
            positionEvents.append({ position_seq: params.seq, user_id: uid, exchange: 'gate', event_type: 'PROTECTION_CANCELLED', payload: { slOrderId: positionData.slOrderId, tpOrderId: positionData.tpOrderId } });
        }
        const resp = await _marketCloseAll(info, creds, _clientText('c', params.decisionKey));
        if (!resp || !resp.ok || !resp.data) {
            const err = _err(resp, 'close rejected');
            db.prepare(`UPDATE at_positions SET status='OPEN', updated_at=datetime('now') WHERE seq=?`).run(params.seq);
            positionEvents.append({ position_seq: params.seq, user_id: uid, exchange: 'gate', event_type: 'CLOSE_REJECTED_REVERT', from_state: 'CLOSING', to_state: 'OPEN', payload: { reason: 'CLOSE_REJECTED', err: { code: err.code, message: err.message } } });
            return { ok: false, error: err, seq: params.seq };
        }
        const o = resp.data;
        positionStateMachine.transition(params.seq, 'CLOSING', 'CLOSED', { closeOrderId: String(o.id), closePrice: o.fill_price, source: params.source });
        try {
            const closedData = { ...positionData, closeOrderId: String(o.id), closePrice: o.fill_price, source: params.source };
            db.prepare(`INSERT OR REPLACE INTO at_closed (seq, data, closed_at, user_id, exchange) VALUES (?, ?, datetime('now'), ?, 'gate')`).run(params.seq, JSON.stringify(closedData), uid);
        } catch (e) { try { require('./logger').warn('GATE', `[closePosition] at_closed archive failed seq=${params.seq}: ${e.message}`); } catch (_) {} }
        try { db.prepare(`DELETE FROM at_positions WHERE seq=?`).run(params.seq); } catch (e) { try { require('./logger').warn('GATE', `[closePosition] at_positions delete failed seq=${params.seq}: ${e.message}`); } catch (_) {} }
        positionEvents.append({ position_seq: params.seq, user_id: uid, exchange: 'gate', event_type: 'CLOSED', payload: { closeOrderId: String(o.id), closePrice: o.fill_price, source: params.source } });
        const closedContracts = Math.abs(Number(o.size || 0)) - Math.abs(Number(o.left || 0));
        return {
            ok: true, orderId: String(o.id), clientOrderId: params.decisionKey,
            status: o.status === 'finished' ? 'FILLED' : 'NEW',
            filledQty: closedContracts > 0 ? String(_toCoins(closedContracts, info)) : String(params.qty || positionData.qty || ''),
            avgFillPrice: o.fill_price, ts: Date.now(), rawExchange: 'gate', seq: params.seq,
        };
    } finally {
        orderLock.release(lockKey);
    }
}

async function setLeverage(uid, params, creds) {
    const contract = toGateContract(params.symbol);
    const resp = await _dispatch('POST', `/futures/${SETTLE}/positions/${contract}/leverage`, {}, creds, { query: { leverage: String(params.leverage) } });
    if (resp && resp.ok) return { ok: true, leverage: params.leverage, rawExchange: 'gate' };
    return { ok: false, error: _err(resp, 'leverage rejected'), rawExchange: 'gate' };
}

async function _accounts(creds) {
    return _dispatch('GET', `/futures/${SETTLE}/accounts`, {}, creds);
}

async function ensureSymbolReady(uid, params, creds) {
    // Modul hedge (dual) schimba regulile de inchidere: refuzam clar in loc sa trimitem ordine gresite.
    const acc = await _accounts(creds);
    if (!acc || !acc.ok || !acc.data) return { ok: false, error: _err(acc, 'account unavailable'), rawExchange: 'gate' };
    if (acc.data.in_dual_mode === true || (acc.data.position_mode && acc.data.position_mode !== 'single')) {
        return { ok: false, error: canonicalErrors.create('ErrInvalidParams', 'Gate account is in HEDGE (dual) position mode — switch it to single (one-way) mode in Gate futures settings'), rawExchange: 'gate' };
    }
    const lev = await setLeverage(uid, params, creds);
    if (!lev.ok) return { ok: false, error: lev.error, rawExchange: 'gate' };
    // levier != 0 = marja IZOLATA la Gate (documentat). Cross se cere cu leverage=0 + cross_leverage_limit.
    return { ok: true, leverage: params.leverage, marginMode: 'ISOLATED', rawExchange: 'gate' };
}

async function getPositions(uid, params, creds) {
    const path = params && params.symbol ? `/futures/${SETTLE}/positions/${toGateContract(params.symbol)}` : `/futures/${SETTLE}/positions`;
    const resp = await _dispatch('GET', path, params && params.symbol ? {} : { holding: true }, creds);
    // ca la Bybit [SYNC-5]: o eroare NU e „nicio pozitie" — aruncam, altfel recon inchide fantome reale
    if (!resp || !resp.ok) {
        if (params && params.symbol && resp && resp.data && /POSITION_NOT_FOUND|NOT_FOUND/i.test(String(resp.data.label || ''))) return [];
        throw canonicalErrors.create('ErrExchangeQuery', `gate getPositions failed: ${(resp && resp.data && (resp.data.label + ' ' + (resp.data.message || ''))) || 'no response'}`.trim());
    }
    const list = Array.isArray(resp.data) ? resp.data : (resp.data ? [resp.data] : null);
    if (!list) throw canonicalErrors.create('ErrExchangeQuery', 'gate getPositions: malformed response');
    const out = [];
    for (const p of list) {
        const size = Number(p.size || 0);
        if (!size) continue;
        const info = await getContractInfo(p.contract, creds);
        out.push({
            symbol: fromGateContract(p.contract),
            side: size > 0 ? 'LONG' : 'SHORT',
            qty: String(_toCoins(size, info)),
            entryPrice: p.entry_price,
            markPrice: p.mark_price,
            unrealizedPnl: p.unrealised_pnl,
            leverage: p.leverage === '0' || Number(p.leverage) === 0 ? (p.cross_leverage_limit || p.lever) : p.leverage,
            marginMode: Number(p.leverage) === 0 ? 'CROSSED' : 'ISOLATED',
            rawExchange: 'gate',
        });
    }
    return out;
}

async function getBalance(uid, creds) {
    const resp = await _accounts(creds);
    if (!resp || !resp.ok || !resp.data) {
        // checklist-ul si verificarea cheii trebuie sa vada eroarea, nu „sold 0"
        throw _err(resp, 'balance unavailable');
    }
    const a = resp.data;
    // cont unificat: soldul cross e la nivel de cont; clasic: available
    const available = a.cross_available != null && a.cross_available !== '' && Number(a.cross_available) > 0 ? a.cross_available : a.available;
    return {
        asset: a.currency || 'USDT',
        walletBalance: String(a.total != null ? a.total : (a.cross_margin_balance || '0')),
        availableBalance: String(available != null ? available : '0'),
        totalUnrealizedPnL: String(a.unrealised_pnl || '0'),
        rawExchange: 'gate',
    };
}

async function getUserTrades(uid, params, creds) {
    const q = { contract: toGateContract(params.symbol), limit: params.limit || 100 };
    const resp = await _dispatch('GET', `/futures/${SETTLE}/my_trades`, q, creds);
    if (!resp || !resp.ok || !Array.isArray(resp.data)) return [];
    const info = await getContractInfo(params.symbol, creds);
    return resp.data
        .filter((t) => (!params.startTime || Number(t.create_time) * 1000 >= params.startTime) && (!params.endTime || Number(t.create_time) * 1000 <= params.endTime))
        .map((t) => ({
            id: String(t.id),
            orderId: String(t.order_id || ''),
            symbol: fromGateContract(t.contract),
            side: Number(t.size) > 0 ? 'BUY' : 'SELL',
            price: t.price,
            qty: String(_toCoins(t.size, info)),
            fee: t.fee,
            feeAsset: 'USDT',
            ts: Math.round(Number(t.create_time) * 1000),
            realizedPnl: null, // Gate nu da PnL per tranzactie aici
            rawExchange: 'gate',
        }));
}

async function ping(uid, creds) {
    const t0 = Date.now();
    try {
        const r = await _accounts(creds);
        return { ok: !!(r && r.ok), latencyMs: Date.now() - t0, rawExchange: 'gate' };
    } catch (e) {
        return { ok: false, latencyMs: Date.now() - t0, error: e.message, rawExchange: 'gate' };
    }
}

/** Anuleaza: intai ca ordin declansat (SL/TP), apoi ca ordin obisnuit. */
async function cancelOrder(uid, params, creds) {
    const id = params.orderId || params.orderLinkId;
    if (!id) return { ok: false, error: canonicalErrors.create('ErrInvalidParams', 'orderId required'), rawExchange: 'gate' };
    const po = await _dispatch('DELETE', `/futures/${SETTLE}/price_orders/${id}`, {}, creds);
    if (po && po.ok) return { ok: true, orderId: String(id), status: 'CANCELED', ts: Date.now(), rawExchange: 'gate' };
    const o = await _dispatch('DELETE', `/futures/${SETTLE}/orders/${id}`, {}, creds);
    if (o && o.ok) return { ok: true, orderId: String(id), status: 'CANCELED', ts: Date.now(), rawExchange: 'gate' };
    return { ok: false, error: _err(o || po, 'cancel failed'), rawExchange: 'gate' };
}

async function placeStopLoss(uid, params, creds) {
    const info = await getContractInfo(params.symbol, creds);
    const r = await _placePriceOrder(info, params.side, 'SL', params.stopPrice, creds);
    if (!r.ok) return { ok: false, error: r.error, rawExchange: 'gate' };
    return { ok: true, slOrderId: r.id, status: 'NEW', ts: Date.now(), rawExchange: 'gate' };
}

async function placeTakeProfit(uid, params, creds) {
    const info = await getContractInfo(params.symbol, creds);
    const r = await _placePriceOrder(info, params.side, 'TP', params.triggerPrice, creds);
    if (!r.ok) return { ok: false, error: r.error, rawExchange: 'gate' };
    return { ok: true, tpOrderId: r.id, status: 'NEW', ts: Date.now(), rawExchange: 'gate' };
}

/** Ordin manual (deschidere sau inchidere reduce-only). quantity in MONEDE. */
async function placeOrder(uid, params, creds) {
    const info = await getContractInfo(params.symbol, creds);
    let body;
    if (params.closePosition) {
        body = { contract: info.contract, size: '0', price: '0', tif: 'ioc', close: true };
    } else {
        const n = _toContracts(params.quantity, info);
        body = {
            contract: info.contract,
            size: String(params.side === 'BUY' ? n : -n),
            price: params.type === 'LIMIT' ? _roundPrice(params.price, info) : '0',
            tif: params.type === 'LIMIT' ? 'gtc' : 'ioc',
        };
        if (params.reduceOnly) body.reduce_only = true;
    }
    if (params.clientOrderId) body.text = _clientText('m', params.clientOrderId);
    const resp = await _dispatch('POST', `/futures/${SETTLE}/orders`, body, creds);
    if (!resp || !resp.ok || !resp.data) return { ok: false, error: _err(resp, 'order rejected'), rawExchange: 'gate' };
    return { ok: true, orderId: String(resp.data.id), status: resp.data.status === 'finished' ? 'FILLED' : 'NEW', ts: Date.now(), rawExchange: 'gate' };
}

async function getOpenOrders(uid, params, creds) {
    const q = { status: 'open' };
    if (params && params.symbol) q.contract = toGateContract(params.symbol);
    const resp = await _dispatch('GET', `/futures/${SETTLE}/orders`, q, creds);
    if (!resp || !resp.ok || !Array.isArray(resp.data)) return [];
    const out = [];
    for (const o of resp.data) {
        const info = await getContractInfo(o.contract, creds);
        out.push({
            orderId: String(o.id), symbol: fromGateContract(o.contract),
            side: Number(o.size) > 0 ? 'BUY' : 'SELL', type: Number(o.price) === 0 ? 'Market' : 'Limit',
            price: o.price, qty: String(_toCoins(o.size, info)), status: o.status,
            reduceOnly: !!(o.is_reduce_only || o.reduce_only), rawExchange: 'gate',
        });
    }
    return out;
}

async function getOrder(uid, params, creds) {
    const resp = await _dispatch('GET', `/futures/${SETTLE}/orders/${params.orderId}`, {}, creds);
    if (!resp || !resp.ok || !resp.data) return null;
    const o = resp.data;
    const info = await getContractInfo(o.contract || params.symbol, creds);
    const filled = Math.abs(Number(o.size || 0)) - Math.abs(Number(o.left || 0));
    return { orderId: String(o.id), status: o.status === 'finished' ? 'FILLED' : 'NEW', avgPrice: o.fill_price, executedQty: String(_toCoins(filled, info)), rawExchange: 'gate' };
}

module.exports = {
    _buildPendingPositionDataGate,
    placeEntry, closePosition,
    ensureSymbolReady, getPositions, getBalance, getUserTrades,
    ping, cancelOrder, placeStopLoss,
    setLeverage, placeOrder, placeTakeProfit, getOpenOrders, getOrder,
    getContractInfo, toGateContract, fromGateContract,
    _toContracts, _toCoins, _priceOrderBody, _roundPrice, _clientText,
    _emergencyClose,
    _enqueueSynthetic, _resetSyntheticQueue, _getLastDispatch,
};
