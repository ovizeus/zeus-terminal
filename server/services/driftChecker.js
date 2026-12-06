'use strict';

// Zeus Terminal — Periodic Drift Checker (Task N)
//
// WebSocket dropouts and REST timeouts can desync serverAT._positions from
// the real exchange state. Brain might think we're FLAT while exchange has
// an active LONG, or vice-versa. Without periodic reconciliation, drift
// can persist for minutes before a trade reveals it.
//
// Every 15min (default), per active user, compare serverAT.getOpenPositions
// vs exchangeOps.getPositions. Three drift types:
//   - exchangeOnly: position on exchange not in DB
//   - dbOnly: position in DB not on exchange
//   - sizeMismatch: same symbol+side, qty diff > 5%
//
// 2 consecutive drift detections → globalHalt + Telegram P0 + audit
// (transient drift from a single WS dropout shouldn't halt; persistent
// drift is real). Clean check resets the consecutive counter. Halt
// fires ONCE per drift episode — debounce prevents spam.
//
// Defensive: getPositions failure is NOT counted as drift (no signal to
// make a decision on). Resets counter to avoid stale escalation.

const DEFAULT_INTERVAL_MS = 15 * 60 * 1000;  // 15 min
const SIZE_TOLERANCE_PCT = 0.05;             // 5%
const CONSECUTIVE_FAILS_TO_HALT = 2;
// [b495] Dupa cate verificari CURATE la rand se ridica singura oprirea pusa de drift (3 × 15 min ≈ 45 min).
const CLEAN_CHECKS_TO_DISARM = 3;

let _timer = null;
// Per-user consecutive drift detection counter.
const _consecutiveFails = new Map();
// Per-user "halt already fired" flag (debounce — don't re-halt on persistent drift)
const _haltFired = new Map();
// [b495] Per-user clean checks in a row (only answers from the exchange count; no answer = no signal).
const _cleanStreak = new Map();

function _normSide(s) { return String(s || '').toUpperCase(); }
function _normSym(s) { return String(s || '').toUpperCase(); }
function _key(sym, side) { return _normSym(sym) + ':' + _normSide(side); }

// [b514] Scoate pozitiile detinute de Zeus Grid (TESTNET/LIVE): le administreaza grid-ul, nu serverAT.
function _gridFilter(userId, exchPos) {
    let gr = null;
    try { gr = require('./grid/gridReal'); } catch (_) { return exchPos; }
    return exchPos.filter(p => !gr.ownsSymbol(userId, p && p.symbol));
}

async function _compare(userId) {
    const serverAT = require('./serverAT');
    const exchangeOps = require('./exchangeOps');
    const { groupPositionsByExchange } = require('./reconHelpers');

    let dbPos = [];
    try {
        dbPos = serverAT.getOpenPositions ? (serverAT.getOpenPositions(userId) || []) : [];
    } catch (_) { dbPos = []; }

    // [DEMO DRIFT FALSE-HALT FIX 2026-10-08] Drop DEMO positions before comparing.
    // They are simulated — there is nothing on the exchange to match them to — yet
    // they carry exchange:'binance', so groupPositionsByExchange filed them under
    // binance and every single one came back as dbOnly. That armed GLOBAL_HALT on
    // a false signal: on 2026-10-08 at 00:55 it fired with dbOnly naming BNBUSDT
    // SHORT, a demo position, and 1079 live entries were blocked over the next 16
    // hours. Demo trading must never halt live trading.
    // Only an explicit mode==='demo' is excluded: a row with no mode is still
    // compared, so a genuinely untracked live position can never hide behind a
    // missing field.
    dbPos = dbPos.filter(p => !(p && p.mode === 'demo'));

    // [P2c.2] Compare PER EXCHANGE. Pre-P2c this compared ALL db positions (any
    // exchange) against only the ACTIVE exchange's held positions — so after a
    // switch a position on a non-active exchange was falsely flagged dbOnly →
    // false GLOBAL HALT. Now each exchange's db positions are checked against
    // THAT exchange (exchangeOps.getPositions exchangeOverride → its own creds).
    const dbByExchange = groupPositionsByExchange(dbPos); // Map exchange→[]
    const exchanges = new Set(dbByExchange.keys());
    // Also check the active exchange so an untracked position there is still caught
    // (exchangeOnly) even when we hold no db position on it.
    try {
        const active = require('./credentialStore').getExchangeCreds(userId);
        if (active && active.exchange) exchanges.add(active.exchange);
    } catch (_) { /* no active creds — fall back to db exchanges only */ }

    const exchangeOnly = [];
    const dbOnly = [];
    const sizeMismatch = [];
    let anySignal = false;
    let lastError = null;

    for (const exchange of exchanges) {
        let exchPos;
        try {
            exchPos = (await exchangeOps.getPositions(userId, { exchangeOverride: exchange })) || [];
        } catch (err) {
            // No signal for THIS exchange — skip it (don't flag its db positions as
            // dbOnly off a transient error). Preserves the defensive no-signal rule.
            lastError = err && err.message ? err.message : String(err);
            continue;
        }
        anySignal = true;
        // Filter zero-qty exchange positions (closed/empty)
        exchPos = exchPos.filter(p => Math.abs(Number(p.qty || 0)) > 0);
        exchPos = _gridFilter(userId, exchPos); // [b514] pozitiile lui Zeus Grid nu sunt drift
        const dbList = dbByExchange.get(exchange) || [];
        const dbMap = new Map(dbList.map(p => [_key(p.symbol, p.side), p]));
        const exchMap = new Map(exchPos.map(p => [_key(p.symbol, p.side), p]));

        for (const [k, p] of exchMap) {
            if (!dbMap.has(k)) {
                exchangeOnly.push({ exchange, symbol: p.symbol, side: _normSide(p.side), qty: Number(p.qty) });
            } else {
                const dbQty = Math.abs(Number(dbMap.get(k).qty || 0));
                const exchQty = Math.abs(Number(p.qty || 0));
                const denom = Math.max(dbQty, exchQty);
                if (denom > 0 && Math.abs(dbQty - exchQty) / denom > SIZE_TOLERANCE_PCT) {
                    sizeMismatch.push({ exchange, symbol: p.symbol, side: _normSide(p.side), dbQty, exchQty });
                }
            }
        }
        for (const [k, p] of dbMap) {
            if (!exchMap.has(k)) {
                dbOnly.push({ exchange, symbol: p.symbol, side: _normSide(p.side), qty: Number(p.qty) });
            }
        }
    }

    if (!anySignal) return { signal: false, error: lastError };
    const diff = { exchangeOnly, dbOnly, sizeMismatch };
    return { signal: true, diff, drift: (exchangeOnly.length + dbOnly.length + sizeMismatch.length) > 0 };
}

// [b495] Ridica oprirea contului DOAR daca a pus-o drift-ul (motiv DRIFT_DETECTED:...). Alte opriri
// (Telegram /kill, decizia omului) nu se ating niciodata automat.
function _maybeAutoDisarm(userId) {
    let st = null;
    try { st = require('./serverAT').getUserHaltState(userId); } catch (_) { return; }
    if (!st || !st.active || !/^DRIFT_DETECTED/.test(String(st.reason || ''))) return;
    try {
        require('./serverAT').setUserHalt(userId, false, 'DRIFT_CLEARED:' + CLEAN_CHECKS_TO_DISARM + '_clean_checks');
        require('./database').auditLog(userId, 'DRIFT_CLEARED_AUTO', { cleanChecks: CLEAN_CHECKS_TO_DISARM, haltReason: st.reason }, null);
    } catch (e) { console.error('[DRIFT-CHECKER] auto-disarm failed:', e.message); }
}

async function checkUser(userId) {
    const r = await _compare(userId);
    if (!r.signal) {
        // No exchange returned a result — no signal at all. Don't count toward
        // consecutive drift, don't halt (same as the pre-P2c single-exchange rule).
        // [b495] Nici nu numara ca verificare curata (fara raspuns nu stim nimic).
        return { driftDetected: false, error: r.error };
    }
    const { exchangeOnly, dbOnly, sizeMismatch } = r.diff;
    const driftDetected = r.drift;

    if (!driftDetected) {
        // Clean — reset counter (allows escalation on future drift to start fresh)
        _consecutiveFails.set(userId, 0);
        // [b495] Episodul de drift s-a terminat → un drift NOU trebuie sa poata opri din nou contul
        // (inainte _haltFired ramanea true pana la repornire, deci dupa `/kill off` un drift nou nu mai oprea nimic).
        _haltFired.delete(userId);
        const streak = (_cleanStreak.get(userId) || 0) + 1;
        _cleanStreak.set(userId, streak);
        if (streak >= CLEAN_CHECKS_TO_DISARM) _maybeAutoDisarm(userId);
        return { driftDetected: false, diff: r.diff, consecutiveFails: 0, cleanStreak: streak };
    }
    _cleanStreak.set(userId, 0);

    const cur = (_consecutiveFails.get(userId) || 0) + 1;
    _consecutiveFails.set(userId, cur);

    if (cur >= CONSECUTIVE_FAILS_TO_HALT && !_haltFired.get(userId)) {
        _haltFired.set(userId, true);
        _fireHaltAlert(userId, { exchangeOnly, dbOnly, sizeMismatch, consecutive: cur });
    }

    return {
        driftDetected: true,
        diff: { exchangeOnly, dbOnly, sizeMismatch },
        consecutiveFails: cur,
    };
}

function _fireHaltAlert(userId, payload) {
    const summary = JSON.stringify({
        exchangeOnly: payload.exchangeOnly.length,
        dbOnly: payload.dbOnly.length,
        sizeMismatch: payload.sizeMismatch.length,
    });
    try {
        const serverAT = require('./serverAT');
        // [b488] doar contul cu drift, nu tot serverul (decis de operator, varianta A)
        serverAT.setUserHalt(userId, true, 'DRIFT_DETECTED:' + summary);
    } catch (e) {
        console.error('[DRIFT-CHECKER] setUserHalt failed:', e.message);
    }

    try {
        const telegram = require('./telegram');
        telegram.sendToUser(userId,
            '🚨 *POSITION DRIFT DETECTED* uid=' + userId + '\n'
            + 'exchange-only: ' + payload.exchangeOnly.length + '\n'
            + 'db-only: ' + payload.dbOnly.length + '\n'
            + 'size-mismatch: ' + payload.sizeMismatch.length + '\n'
            + '_Entries paused on this account only. Manual investigation required._');
    } catch (_) { /* best-effort */ }

    try {
        // [P2c.2 2026-06-08] auditLog is a MODULE-level export of database.js —
        // the old `const { db } = require('./database'); db.auditLog(...)` called
        // it on the RAW better-sqlite3 handle (which has no auditLog) → the halt
        // audit was silently lost to the catch.
        const database = require('./database');
        database.auditLog(userId, 'DRIFT_DETECTED_HALT', {
            exchangeOnly: payload.exchangeOnly,
            dbOnly: payload.dbOnly,
            sizeMismatch: payload.sizeMismatch,
            consecutive: payload.consecutive,
            // [b495] ce a vazut reconcilierea ultima data pe fiecare bursa (diagnostic: 30 nov nu stiam)
            recon: (() => { try { const sa = require('./serverAT'); return sa.getReconSnapshot ? sa.getReconSnapshot(userId) : null; } catch (_) { return null; } })(),
        }, null);
    } catch (_) { /* best-effort */ }
}

// [b495] Butonul „Resume entries" din aplicatie. Verifica ACUM bursa vs baza de date:
// curat → ridica oprirea contului; drift → refuza si spune ce nu se potriveste; fara raspuns → refuza.
async function resumeAccount(userId) {
    const serverAT = require('./serverAT');
    const st = serverAT.getUserHaltState(userId) || {};
    if (!st.active) return { ok: true, wasActive: false };
    // doar opririle puse de drift se ridica din aplicatie; orice alt motiv (viitor) ramane al celui care l-a pus
    if (!/^DRIFT_DETECTED/.test(String(st.reason || ''))) return { ok: false, reason: 'not_drift' };
    const r = await _compare(userId);
    if (!r.signal) return { ok: false, reason: 'no_signal', error: r.error || null };
    if (r.drift) return { ok: false, reason: 'drift', diff: r.diff };
    serverAT.setUserHalt(userId, false, 'RESUMED_BY_USER');
    _consecutiveFails.set(userId, 0);
    _haltFired.delete(userId);
    try { require('./database').auditLog(userId, 'ACCOUNT_HALT_RESUMED_BY_USER', { haltReason: st.reason || null }, null); } catch (_) {}
    return { ok: true, wasActive: true };
}

async function checkAllUsers() {
    try {
        // [P2c.2 2026-06-08] Enumerate active-exchange users directly from the
        // exchange_accounts table (canonical pattern — see pnlReconCron.js,
        // serverAT recon). The old `db.listActiveExchangeUsers` existed NOWHERE
        // (neither on the raw handle nor as a module export) → users always [] →
        // checkAllUsers was INERT and the whole drift checker never ran.
        const { db } = require('./database');
        let users = [];
        try {
            users = db.prepare(
                'SELECT DISTINCT user_id FROM exchange_accounts WHERE is_active = 1'
            ).all() || [];
        } catch (qe) {
            console.error('[DRIFT-CHECKER] active-user query failed:', qe.message);
            return;
        }
        for (const u of users) {
            const uid = u && (u.user_id != null ? u.user_id : u.id);
            if (!uid) continue;
            try { await checkUser(uid); } catch (_) { /* per-user resilience */ }
        }
    } catch (e) {
        console.error('[DRIFT-CHECKER] checkAllUsers error:', e.message);
    }
}

function start(opts) {
    if (_timer) return;
    const intervalMs = (opts && Number(opts.intervalMs) > 0)
        ? Number(opts.intervalMs)
        : DEFAULT_INTERVAL_MS;
    _timer = setInterval(() => { checkAllUsers().catch(() => {}); }, intervalMs);
    console.log('[DRIFT-CHECKER] started interval=' + intervalMs + 'ms tolerance=' + (SIZE_TOLERANCE_PCT * 100) + '%');
}

function stop() {
    if (_timer) {
        clearInterval(_timer);
        _timer = null;
    }
}

function _reset() {
    _consecutiveFails.clear();
    _haltFired.clear();
    _cleanStreak.clear();
    if (_timer) { clearInterval(_timer); _timer = null; }
}

module.exports = {
    _gridFilter,
    start, stop, checkUser, checkAllUsers, resumeAccount, _reset,
    DEFAULT_INTERVAL_MS, SIZE_TOLERANCE_PCT, CLEAN_CHECKS_TO_DISARM,
};
