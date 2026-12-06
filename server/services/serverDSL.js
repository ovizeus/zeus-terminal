// Zeus Terminal — Server-side DSL (Dynamic Stop Loss) Engine
// Port of client dsl.js runDSLBrain() — pure computation, no UI/DOM
// 3 phases: Activation → Pivot Tracking → Impulse Validation
'use strict';

const logger = require('./logger');
const audit = require('./audit');

// [M15] Reduced from 200 → 80 per-position. With 100 active positions worst-case
// we cap at 8K entries (was 20K). Each entry ~200B → ~1.6MB worst case.
const DSL_MAX_LOG = 80;

// ══════════════════════════════════════════════════════════════════
// DSL Configuration Defaults (mirrors client TC/global defaults)
// ══════════════════════════════════════════════════════════════════
// [DSL-SEMANTIC-FIX] impulseVPct is now DELTA from PR (not from cur).
// New formula: IV = PR * (1 + impulseVPct/100). Presets recalibrated accordingly.
const DSL_DEFAULTS = {
    openDslPct: 0.60,
    pivotLeftPct: 0.80,
    pivotRightPct: 0.70,
    impulseVPct: 0.30,
};

// Authoritative Brain DSL mode presets (IV = delta from PR)
const DSL_PRESETS = {
    fast: { openDslPct: 0.35, pivotLeftPct: 0.50, pivotRightPct: 0.40, impulseVPct: 0.20 },
    tp: { openDslPct: 0.40, pivotLeftPct: 0.55, pivotRightPct: 0.45, impulseVPct: 0.25 },
    def: { openDslPct: 0.60, pivotLeftPct: 0.80, pivotRightPct: 0.70, impulseVPct: 0.30 },
    atr: { openDslPct: 0.80, pivotLeftPct: 1.10, pivotRightPct: 0.90, impulseVPct: 0.35 },
    swing: { openDslPct: 1.00, pivotLeftPct: 1.30, pivotRightPct: 1.10, impulseVPct: 0.40 },
};

function getPreset(mode) {
    return Object.assign({}, DSL_PRESETS[(mode || '').toLowerCase()] || DSL_DEFAULTS);
}

const DSL_CLAMPS = {
    openDslPct: { min: 0.01, max: 100 },
    pivotLeftPct: { min: 0.01, max: 100 },
    pivotRightPct: { min: 0.01, max: 100 },
    impulseVPct: { min: 0.01, max: 100 },
};

// ── Per-position DSL state store ──
const _states = new Map();  // posId → DSL state object

// ══════════════════════════════════════════════════════════════════
// Sanitize DSL params (non-blocking, clamp to sane ranges)
// ══════════════════════════════════════════════════════════════════
function _sanitizeParams(raw) {
    const out = {};
    for (const key of ['openDslPct', 'pivotLeftPct', 'pivotRightPct', 'impulseVPct']) {
        let v = raw[key];
        const c = DSL_CLAMPS[key];
        const d = DSL_DEFAULTS[key];
        if (!Number.isFinite(v) || v === null || v === undefined) v = d;
        if (v < c.min) v = c.min;
        if (v > c.max) v = c.max;
        out[key] = v;
    }
    // [DSL-SEMANTIC-FIX] impulseVPct is now a DELTA from PR, so it can be
    // smaller than pivotRightPct. No cross-field constraint needed.
    return out;
}

// ── Safety guard for prices ──
function _safePrice(val, fallback) {
    if (!Number.isFinite(val) || val <= 0 || val > 1e12) return fallback;
    return val;
}

// ══════════════════════════════════════════════════════════════════
// attach(position) — initialize DSL tracking for a new position
// Call immediately after shadow/live entry is created
// position must have: { seq, symbol, side, price, sl, tp }
// ══════════════════════════════════════════════════════════════════
// [b521] pretul in MESAJE (log/card): 2 zecimale la preturi mari, 5 cifre semnificative la monede mici.
// Inainte toFixed(2) → DOGE aparea „$0.05" in loc de $0.04655. Doar textul — valorile nu se ating.
function _fp(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '0';
    if (Math.abs(n) >= 100) return n.toFixed(2);
    let t = String(Number(n.toPrecision(5)));
    if (t.indexOf('e') >= 0) return t;
    const dot = t.indexOf('.');
    if (dot < 0) t += '.00'; else if (t.length - dot - 1 < 2) t += '0';
    return t;
}

function attach(position, params, savedProgress) {
    const id = String(position.seq);
    const p = _sanitizeParams(params || DSL_DEFAULTS);
    const isLong = position.side === 'LONG';

    // Compute activation target from entry price
    const activationPrice = isLong
        ? position.price * (1 + p.openDslPct / 100)
        : position.price * (1 - p.openDslPct / 100);

    const state = {
        id: id,
        userId: position.userId || null,
        symbol: position.symbol,
        side: position.side,
        // [P4] Carry the position's exchange so a DSL-driven close routes to the
        // right venue and the UI can label the order's exchange. null for demo/legacy.
        exchange: position.exchange || null,
        entry: position.price,
        originalSL: position.sl,
        originalTP: position.tp,
        currentSL: position.sl,     // effective SL (DSL will modify this)
        params: p,
        // Phase tracking
        active: false,              // Phase 1 activated?
        activationPrice: activationPrice,
        progress: 0,                // 0-100% toward activation
        // Pivot structure (set on activation)
        pivotLeft: null,            // SL level (the one that moves on Impulse)
        pivotRight: null,           // tracking level (follows price)
        impulseVal: null,           // Impulse Validation level
        yellowLine: null,           // current price tracking
        impulseTriggered: false,    // inside Phase 3?
        // TTP (Trailing Take Profit)
        ttpArmed: false,
        ttpPeak: null,
        // History
        log: [],
        phaseChanges: 0,
    };

    // Restore persisted DSL progress (survives server restart)
    if (savedProgress && typeof savedProgress === 'object' && savedProgress.active) {
        state.active = true;
        state.progress = savedProgress.progress || 0;
        state.activationPrice = savedProgress.activationPrice || activationPrice;
        state.currentSL = savedProgress.currentSL || position.sl;
        state.pivotLeft = savedProgress.pivotLeft || null;
        state.pivotRight = savedProgress.pivotRight || null;
        state.impulseVal = savedProgress.impulseVal || null;
        state.ttpArmed = !!savedProgress.ttpArmed;
        state.ttpPeak = savedProgress.ttpPeak || null;
        state.phaseChanges = savedProgress.phaseChanges || 0;
        state.log.push({ ts: Date.now(), msg: `Restored from DB — phase=${_getPhase(state)} PL=$${_fp(state.pivotLeft || 0)}` });
    }

    _states.set(id, state);
    const restoredTag = (savedProgress && savedProgress.active) ? ' [RESTORED]' : '';
    var _slDisplay = state.currentSL || position.sl || 0;
    logger.info('DSL', `[S${id}] Attached ${position.side} ${position.symbol} @ $${_fp(position.price)} | Activation: $${_fp(activationPrice)} | SL: $${_fp(_slDisplay)}${restoredTag}`);
    return state;
}

// ══════════════════════════════════════════════════════════════════
// attachActive(position, params, capPct) — [ML-DSL-FULL Phase 1]
// Attach DSL ALREADY ACTIVE (Phase 2) at entry, with the initial stop (pivotLeft)
// set to the ML loss-cap (capPct % from entry) instead of waiting for a profit gate.
// The cap is clamped to never be LOOSER than the exchange hard SL (originalSL): the
// tighter of the two wins. Pivots then trail/ratchet exactly as the normal active DSL.
// ══════════════════════════════════════════════════════════════════
function attachActive(position, params, capPct) {
    const id = String(position.seq);
    const p = _sanitizeParams(params || DSL_DEFAULTS);
    const isLong = position.side === 'LONG';
    const cap = (Number.isFinite(capPct) && capPct > 0) ? capPct : p.pivotLeftPct;

    // ML loss-cap stop from entry
    let pivotLeft = isLong ? position.price * (1 - cap / 100) : position.price * (1 + cap / 100);
    // Never looser than the exchange hard SL — keep the tighter of (ML cap, hard SL).
    if (position.sl != null && Number.isFinite(position.sl) && position.sl > 0) {
        pivotLeft = isLong ? Math.max(pivotLeft, position.sl) : Math.min(pivotLeft, position.sl);
    }
    const pivotRight = isLong ? position.price * (1 + p.pivotRightPct / 100) : position.price * (1 - p.pivotRightPct / 100);
    let impulseVal = isLong ? pivotRight * (1 + p.impulseVPct / 100) : pivotRight * (1 - p.impulseVPct / 100);
    pivotLeft = _safePrice(pivotLeft, position.sl || position.price);
    impulseVal = _safePrice(impulseVal, pivotRight);

    const state = {
        id, userId: position.userId || null, symbol: position.symbol, side: position.side,
        exchange: position.exchange || null,
        entry: position.price, originalSL: position.sl, originalTP: position.tp,
        currentSL: pivotLeft, params: p,
        active: true, activationPrice: position.price, progress: 100,
        pivotLeft, pivotRight, impulseVal, yellowLine: position.price,
        impulseTriggered: false, ttpArmed: false, ttpPeak: null, log: [], phaseChanges: 0,
        mlCapPct: cap, mlActiveFromEntry: true,
    };
    state.log.push({ ts: Date.now(), msg: `ACTIVE@entry cap=${cap.toFixed(2)}% PL=$${_fp(pivotLeft)} PR=$${_fp(pivotRight)}` });
    _states.set(id, state);
    logger.info('DSL', `[S${id}] ⚡ ACTIVE-from-entry ${position.side} ${position.symbol} @ $${_fp(position.price)} | cap ${cap.toFixed(2)}% | PL $${_fp(pivotLeft)} (hard SL $${_fp(position.sl || 0)})`);
    return state;
}

// ══════════════════════════════════════════════════════════════════
// applyMlParams(posId, mlParams) — [ML-DSL-FULL Phase 2]
// Let the ML policy retune the live pivot WIDTHS mid-trade (continuous control).
// mlParams = { plPct, prPct, ivPct } (mlDslPolicy.decide output, already dslSafety-clamped).
// Sanitized + clamped here too (defence-in-depth). Only the widths change — the current
// pivot LEVELS still move via tick()'s monotonic ratchet, so this never loosens a live stop.
// ══════════════════════════════════════════════════════════════════
function applyMlParams(posId, mlParams) {
    const s = _states.get(String(posId));
    if (!s || !mlParams) return false;
    s.params = _sanitizeParams({
        openDslPct: s.params.openDslPct,
        pivotLeftPct: Number.isFinite(mlParams.plPct) ? mlParams.plPct : s.params.pivotLeftPct,
        pivotRightPct: Number.isFinite(mlParams.prPct) ? mlParams.prPct : s.params.pivotRightPct,
        impulseVPct: Number.isFinite(mlParams.ivPct) ? mlParams.ivPct : s.params.impulseVPct,
    });
    return true;
}

// ══════════════════════════════════════════════════════════════════
// tick(posId, price) — run one DSL brain cycle for a position
// Returns { currentSL, plExit, ttpExit, phase, changed }
//   plExit = true → Pivot Left hit, close position
//   ttpExit = true → Trailing TP triggered, close position
//   changed = true → SL moved (for live order update)
// ══════════════════════════════════════════════════════════════════
function tick(posId, price) {
    const id = String(posId);
    const s = _states.get(id);
    if (!s) return { currentSL: 0, plExit: false, ttpExit: false, phase: 'NONE', changed: false };

    if (!Number.isFinite(price) || price <= 0) {
        return { currentSL: s.currentSL, plExit: false, ttpExit: false, phase: _getPhase(s), changed: false };
    }

    // [ZT-AUD-008] Stamp every valid tick for freshness detection
    s.lastTickTs = Date.now();

    // [H2] Cap log length — trim oldest entries
    if (s.log.length > DSL_MAX_LOG) s.log.splice(0, s.log.length - DSL_MAX_LOG);

    const isLong = s.side === 'LONG';
    const p = s.params;
    let changed = false;
    let plExit = false;
    let ttpExit = false;

    // ── Progress toward activation ──
    const entryToTarget = isLong ? (s.activationPrice - s.entry) : (s.entry - s.activationPrice);
    const entryToCur = isLong ? (price - s.entry) : (s.entry - price);
    s.progress = entryToTarget > 0 ? Math.max(0, Math.min(100, (entryToCur / entryToTarget) * 100)) : 0;

    // ═══════════════════════════════════════════════════════
    // PHASE 1: ACTIVATION — price reaches activation target
    // ═══════════════════════════════════════════════════════
    const activationHit = isLong ? (price >= s.activationPrice) : (price <= s.activationPrice);
    if (!s.active && activationHit) {
        s.active = true;
        s.yellowLine = price;

        // Pivot Left = new SL, behind DSL anchor
        s.pivotLeft = isLong
            ? price * (1 - p.pivotLeftPct / 100)
            : price * (1 + p.pivotLeftPct / 100);

        // Pivot Right = ahead of DSL anchor (trails price on Phase 2)
        s.pivotRight = isLong
            ? price * (1 + p.pivotRightPct / 100)
            : price * (1 - p.pivotRightPct / 100);

        // [DSL-SEMANTIC-FIX] Impulse Validation = delta from PR, NOT from price.
        s.impulseVal = isLong
            ? s.pivotRight * (1 + p.impulseVPct / 100)
            : s.pivotRight * (1 - p.impulseVPct / 100);

        // Safety guards
        s.pivotLeft = _safePrice(s.pivotLeft, s.originalSL);
        s.pivotRight = _safePrice(s.pivotRight, price);
        s.impulseVal = _safePrice(s.impulseVal, s.pivotRight);

        // [AUDIT-20260619 P1-3] Activation must NEVER loosen the stop below the
        // user's original SL. With a wide preset + a tighter user stop, the raw
        // pivotLeft can land further from price than originalSL. Clamp toward the
        // trader: LONG keeps the HIGHER stop, SHORT keeps the LOWER one.
        if (s.originalSL != null && Number.isFinite(s.originalSL) && s.originalSL > 0) {
            s.pivotLeft = isLong
                ? Math.max(s.pivotLeft, s.originalSL)
                : Math.min(s.pivotLeft, s.originalSL);
        }

        // Pivot Left becomes the new effective SL
        s.currentSL = s.pivotLeft;
        changed = true;

        const msg = `DSL activated @$${_fp(price)} | PL=$${_fp(s.pivotLeft)} PR=$${_fp(s.pivotRight)} IV=$${_fp(s.impulseVal)}`;
        s.log.push({ ts: Date.now(), msg });
        s.phaseChanges++;
        logger.info('DSL', `[S${s.id}] 🎯 ${msg}`);
        audit.record('DSL_ACTIVATION', { userId: s.userId, posId: s.id, symbol: s.symbol, side: s.side, price, pivotLeft: s.pivotLeft, pivotRight: s.pivotRight, impulseVal: s.impulseVal }, 'SERVER_AT');
    }

    // ═══════════════════════════════════════════════════════
    // PHASE 2: ACTIVE — track price, check PL exit
    // ═══════════════════════════════════════════════════════
    if (s.active) {
        // Yellow line tracks current price
        s.yellowLine = price;

        // Pivot Right syncs with current price
        s.pivotRight = isLong
            ? price * (1 + p.pivotRightPct / 100)
            : price * (1 - p.pivotRightPct / 100);

        // ── PIVOT LEFT EXIT CHECK ──
        // If price hits Pivot Left → close position (protection triggered)
        if (s.pivotLeft > 0) {
            const plHit = isLong ? (price <= s.pivotLeft) : (price >= s.pivotLeft);
            if (plHit) {
                plExit = true;
                const msg = `PL Exit @$${_fp(price)} (PL=$${_fp(s.pivotLeft)})`;
                s.log.push({ ts: Date.now(), msg });
                logger.info('DSL', `[S${s.id}] 🎯 ${msg}`);
                // Don't detach here — let caller handle exit flow
                return { currentSL: s.currentSL, plExit: true, ttpExit: false, phase: _getPhase(s), changed };
            }
        }

        // ═══════════════════════════════════════════════════════
        // PHASE 3: IMPULSE VALIDATION — PR reaches IV level
        // ═══════════════════════════════════════════════════════
        if (!Number.isFinite(s.pivotRight) || !Number.isFinite(s.impulseVal)) {
            return { currentSL: s.currentSL, plExit: false, ttpExit: false, phase: _getPhase(s), changed };
        }
        const prDistPct = Math.abs(price - s.pivotRight) / price * 100;
        const ivConditionMet = prDistPct >= 0.05 && (isLong
            ? (s.pivotRight >= s.impulseVal)
            : (s.pivotRight <= s.impulseVal));

        if (ivConditionMet) {
            if (!s.impulseTriggered) {
                s.impulseTriggered = true;

                const oldPL = s.pivotLeft;
                const oldIV = s.impulseVal;

                // [DSL-SEMANTIC-FIX] At impulse: PL tightens to cur, new PR = cur+PR%,
                // new IV = new PR * (1 + iv%/100). IV is always delta from PR.
                const newPR = isLong
                    ? price * (1 + p.pivotRightPct / 100)
                    : price * (1 - p.pivotRightPct / 100);
                s.impulseVal = isLong
                    ? newPR * (1 + p.impulseVPct / 100)
                    : newPR * (1 - p.impulseVPct / 100);

                // Pivot Left moves toward current price (SL tightens)
                s.pivotLeft = isLong
                    ? price * (1 - p.pivotLeftPct / 100)
                    : price * (1 + p.pivotLeftPct / 100);

                // Safety guards
                s.impulseVal = _safePrice(s.impulseVal, oldIV);
                s.pivotLeft = _safePrice(s.pivotLeft, oldPL);

                // Monotonic guard: PL can only tighten, never weaken
                if (isLong) {
                    s.pivotLeft = Math.max(oldPL, s.pivotLeft);
                } else {
                    s.pivotLeft = Math.min(oldPL, s.pivotLeft);
                }

                // Update effective SL
                if (s.currentSL !== s.pivotLeft) {
                    s.currentSL = s.pivotLeft;
                    changed = true;
                }

                s.phaseChanges++;
                const msg = `IMPULSE: PL $${_fp(oldPL)}→$${_fp(s.pivotLeft)} | IV $${_fp(oldIV)}→$${_fp(s.impulseVal)}`;
                s.log.push({ ts: Date.now(), msg });
                logger.info('DSL', `[S${s.id}] ⚡ ${msg}`);
                audit.record('DSL_IMPULSE', { userId: s.userId, posId: s.id, symbol: s.symbol, side: s.side, price, oldPL, newPL: s.pivotLeft, oldIV, newIV: s.impulseVal, phaseChanges: s.phaseChanges }, 'SERVER_AT');
            }
        } else {
            // Price left IV zone → reset for next impulse
            if (s.impulseTriggered) s.impulseTriggered = false;
        }

        // [DSL-SEMANTIC-FIX] TTP removed — only PL exit closes DSL positions.
        // Pivots must capture the full move; no secondary retrace-based exit.
    }

    return { currentSL: s.currentSL, plExit, ttpExit, phase: _getPhase(s), changed };
}

// ══════════════════════════════════════════════════════════════════
// detach(posId) — clean up DSL state for a closed position
// ══════════════════════════════════════════════════════════════════
function detach(posId) {
    const id = String(posId);
    const s = _states.get(id);
    if (s) {
        logger.info('DSL', `[S${id}] Detached ${s.side} ${s.symbol} | Phase changes: ${s.phaseChanges}`);
    }
    _states.delete(id);
}

// ══════════════════════════════════════════════════════════════════
// getState(posId) — get DSL state for display / telegram
// ══════════════════════════════════════════════════════════════════
function getState(posId) {
    const id = String(posId);
    const s = _states.get(id);
    if (!s) return null;
    return {
        phase: _getPhase(s),
        active: s.active,
        exchange: s.exchange || null,  // [P4] venue label for UI + DSL-driven close routing
        progress: +s.progress.toFixed(1),
        currentSL: s.currentSL,
        originalSL: s.originalSL,
        activationPrice: s.activationPrice,
        pivotLeft: s.pivotLeft,
        pivotRight: s.pivotRight,
        impulseVal: s.impulseVal,
        ttpArmed: s.ttpArmed,
        ttpPeak: s.ttpPeak,
        phaseChanges: s.phaseChanges,
        logCount: s.log.length,
        lastLog: s.log.length > 0 ? s.log[s.log.length - 1].msg : null,
        lastTickTs: s.lastTickTs || 0, // [ZT-AUD-008] freshness timestamp
        // [ML-DSL-FULL P2/P3] live pivot widths + ML-cap context for the read-only DSL Drive cockpit
        params: s.params,
        mlCapPct: s.mlCapPct != null ? s.mlCapPct : null,
        mlActiveFromEntry: !!s.mlActiveFromEntry,
    };
}

// ══════════════════════════════════════════════════════════════════
// getAllStates() — get summary of all active DSL states
// ══════════════════════════════════════════════════════════════════
function getAllStates() {
    const out = {};
    for (const [id, s] of _states) {
        out[id] = {
            phase: _getPhase(s),
            progress: +s.progress.toFixed(1),
            currentSL: s.currentSL,
            active: s.active,
            ttpArmed: s.ttpArmed,
        };
    }
    return out;
}

// ══════════════════════════════════════════════════════════════════
// Helper
// ══════════════════════════════════════════════════════════════════
function _getPhase(s) {
    if (!s.active) return 'WAITING';
    if (s.impulseTriggered) return 'IMPULSE';
    return 'PIVOT';
}

// [RT-04] Hourly cleanup of orphan DSL states (no tick in 2 hours)
setInterval(() => {
    const cutoff = Date.now() - 7200000;
    for (const [id, s] of _states) {
        if (s.lastTickTs && s.lastTickTs < cutoff) {
            logger.info('DSL', `[S${id}] Orphan cleanup — no tick for 2h`);
            // [Day 19] Doctor P3 alert — DSL state went stale (2h no tick).
            try {
                require('./ml/_doctor/eventBus').emit({
                    eventType: 'alert', severity: 'P3',
                    moduleId: 'serverDSL.orphanCleanup', ts: Date.now(),
                    payload: { stateId: id, symbol: s.symbol, side: s.side, lastTickTs: s.lastTickTs }
                });
            } catch (_) { /* telemetry never blocks */ }
            _states.delete(id);
        }
    }
}, 3600000);

// Pure counterfactual replay — runs the same activation→pivot→PL logic as tick(),
// but on a LOCAL state (no _states map, no logging, no side effects). Used by the
// ML-DSL learner to estimate the baseline preset's PnL over an actual price path.
function simulate(params, posMeta, prices) {
  const p = { openDslPct: +params.openDslPct, pivotLeftPct: +params.pivotLeftPct, pivotRightPct: +params.pivotRightPct, impulseVPct: +params.impulseVPct };
  const isLong = (posMeta.side || 'LONG') === 'LONG';
  const entry = +posMeta.entry;
  const originalSL = +posMeta.originalSL;
  if (!(entry > 0) || !Array.isArray(prices) || prices.length === 0) return { exitReason: 'NONE', exitPrice: entry || 0, pnlPct: 0 };
  const activationPrice = isLong ? entry * (1 + p.openDslPct / 100) : entry * (1 - p.openDslPct / 100);
  const pnlAt = (px) => (isLong ? (px - entry) / entry : (entry - px) / entry) * 100;

  // [AUDIT-20260619 P2] Faithful replay of the REAL tick() pivot logic so the ML-DSL
  // learner's baseline counterfactual matches what actually runs (no biased advantage).
  // Previously this trailed pivotLeft CONTINUOUSLY every tick — a tighter, better-
  // protected stop than the real engine, which only ratchets pivotLeft at DISCRETE
  // impulse-validation events. Now: activation floors pivotLeft at originalSL (tick
  // Phase 1 + the P1-3 fix), Phase 2 tracks pivotRight + checks the PL exit, Phase 3
  // tightens pivotLeft ONLY when the impulse condition fires (impulseTriggered gate).
  let active = false, pivotLeft = originalSL, pivotRight = 0, impulseVal = 0, impulseTriggered = false;

  for (const price of prices) {
    if (!Number.isFinite(price)) continue;

    if (!active) {
      // Pre-activation: the position's stop is the original SL.
      if ((isLong && price <= originalSL) || (!isLong && price >= originalSL)) {
        return { exitReason: 'SL', exitPrice: originalSL, pnlPct: pnlAt(originalSL) };
      }
      if ((isLong && price >= activationPrice) || (!isLong && price <= activationPrice)) {
        active = true;
        pivotLeft = isLong ? price * (1 - p.pivotLeftPct / 100) : price * (1 + p.pivotLeftPct / 100);
        pivotLeft = isLong ? Math.max(pivotLeft, originalSL) : Math.min(pivotLeft, originalSL); // floor (tick Phase 1 + P1-3)
        pivotRight = isLong ? price * (1 + p.pivotRightPct / 100) : price * (1 - p.pivotRightPct / 100);
        impulseVal = isLong ? pivotRight * (1 + p.impulseVPct / 100) : pivotRight * (1 - p.impulseVPct / 100);
        // fall through to Phase 2 in this same tick (mirrors tick())
      } else {
        continue;
      }
    }

    // Phase 2: pivotRight tracks price; check the PL exit (the stop).
    pivotRight = isLong ? price * (1 + p.pivotRightPct / 100) : price * (1 - p.pivotRightPct / 100);
    if ((isLong && price <= pivotLeft) || (!isLong && price >= pivotLeft)) {
      return { exitReason: 'DSL_PL', exitPrice: pivotLeft, pnlPct: pnlAt(pivotLeft) };
    }

    // Phase 3: impulse validation — tighten pivotLeft ONLY on a fresh impulse trigger.
    if (Number.isFinite(pivotRight) && Number.isFinite(impulseVal)) {
      const prDistPct = Math.abs(price - pivotRight) / price * 100;
      const ivConditionMet = prDistPct >= 0.05 && (isLong ? (pivotRight >= impulseVal) : (pivotRight <= impulseVal));
      if (ivConditionMet) {
        if (!impulseTriggered) {
          impulseTriggered = true;
          const oldPL = pivotLeft;
          const newPR = isLong ? price * (1 + p.pivotRightPct / 100) : price * (1 - p.pivotRightPct / 100);
          impulseVal = isLong ? newPR * (1 + p.impulseVPct / 100) : newPR * (1 - p.impulseVPct / 100);
          const newPL = isLong ? price * (1 - p.pivotLeftPct / 100) : price * (1 + p.pivotLeftPct / 100);
          pivotLeft = isLong ? Math.max(oldPL, newPL) : Math.min(oldPL, newPL); // monotonic tighten
        }
      } else {
        impulseTriggered = false; // price left IV zone → re-arm for next impulse (tick parity)
      }
    }
  }
  const last = prices[prices.length - 1];
  return { exitReason: 'END', exitPrice: last, pnlPct: pnlAt(last) };
}

// ══════════════════════════════════════════════════════════════════
// simulateMlPath(posMeta, samples) — FAITHFUL counterfactual of the ML
// driving the DSL in real-time. Mirrors simulate()'s activation→pivot→impulse
// machine EXACTLY, but resolves the pivot widths PER-TICK from each sample's ML
// proposal and honours the ML action:
//   • EXIT    → close now at this tick's price (momentum reversed hard), any phase.
//   • TIGHTEN → ratchet pivotLeft toward price (monotonic) to lock profit, even
//               without an impulse trigger — the policy's "lock profit" lever.
//   • LOOSEN/HOLD/BREATHER → ride the proposed (typically wider) widths; pivotLeft
//               still ratchets on the normal impulse trigger.
// samples: [{ p, ts, ml: { plPct, prPct, ivPct, action } | null }]. A sample with no
// ml falls back to posMeta.fallbackParams (the preset). openDslPct (the activation
// gate) stays POSITION-controlled via posMeta — the ML never moves activation.
// Pure: no _states map, no logging, no side effects. Returns { exitReason, exitPrice, pnlPct }.
// The SAME engine drives Phase-2 live control, so its mechanics must match simulate().
// ══════════════════════════════════════════════════════════════════
function simulateMlPath(posMeta, samples) {
  if (!posMeta) return { exitReason: 'NONE', exitPrice: 0, pnlPct: 0 };
  const isLong = (posMeta.side || 'LONG') === 'LONG';
  const entry = +posMeta.entry;
  const originalSL = +posMeta.originalSL;
  const openDslPct = Number.isFinite(+posMeta.openDslPct) ? +posMeta.openDslPct : DSL_DEFAULTS.openDslPct;
  const fb = _sanitizeParams(posMeta.fallbackParams || DSL_DEFAULTS);
  if (!(entry > 0) || !Array.isArray(samples) || samples.length === 0) {
    return { exitReason: 'NONE', exitPrice: entry > 0 ? entry : 0, pnlPct: 0 };
  }
  const activationPrice = isLong ? entry * (1 + openDslPct / 100) : entry * (1 - openDslPct / 100);
  const pnlAt = (px) => (isLong ? (px - entry) / entry : (entry - px) / entry) * 100;

  // Per-tick pivot widths from the ML proposal, falling back to the preset when absent.
  const widthsFor = (ml) => {
    if (ml && Number.isFinite(+ml.plPct) && Number.isFinite(+ml.prPct) && Number.isFinite(+ml.ivPct)) {
      return _sanitizeParams({ openDslPct, pivotLeftPct: +ml.plPct, pivotRightPct: +ml.prPct, impulseVPct: +ml.ivPct });
    }
    return fb;
  };

  let active = false, pivotLeft = originalSL, pivotRight = 0, impulseVal = 0, impulseTriggered = false;

  for (const s of samples) {
    if (!s || !Number.isFinite(s.p)) continue;
    const price = s.p;
    const ml = s.ml || null;
    const action = ml && ml.action ? String(ml.action).toUpperCase() : 'HOLD';
    const p = widthsFor(ml);

    // ML hard-reversal exit — close now, any phase (mirrors the policy's EXIT intent).
    if (action === 'EXIT') {
      return { exitReason: 'ML_EXIT', exitPrice: price, pnlPct: pnlAt(price) };
    }

    if (!active) {
      if ((isLong && price <= originalSL) || (!isLong && price >= originalSL)) {
        return { exitReason: 'SL', exitPrice: originalSL, pnlPct: pnlAt(originalSL) };
      }
      if ((isLong && price >= activationPrice) || (!isLong && price <= activationPrice)) {
        active = true;
        pivotLeft = isLong ? price * (1 - p.pivotLeftPct / 100) : price * (1 + p.pivotLeftPct / 100);
        pivotLeft = isLong ? Math.max(pivotLeft, originalSL) : Math.min(pivotLeft, originalSL); // floor (tick Phase 1 + P1-3)
        pivotRight = isLong ? price * (1 + p.pivotRightPct / 100) : price * (1 - p.pivotRightPct / 100);
        impulseVal = isLong ? pivotRight * (1 + p.impulseVPct / 100) : pivotRight * (1 - p.impulseVPct / 100);
        // fall through to Phase 2 in this same tick (mirrors simulate())
      } else {
        continue;
      }
    }

    // Phase 2: pivotRight tracks price with this tick's PR width; check the PL exit.
    pivotRight = isLong ? price * (1 + p.pivotRightPct / 100) : price * (1 - p.pivotRightPct / 100);
    if ((isLong && price <= pivotLeft) || (!isLong && price >= pivotLeft)) {
      return { exitReason: 'DSL_PL', exitPrice: pivotLeft, pnlPct: pnlAt(pivotLeft) };
    }

    // ML TIGHTEN — actively ratchet pivotLeft toward price (monotonic) to lock profit,
    // independent of the impulse trigger.
    if (action === 'TIGHTEN') {
      const cand = isLong ? price * (1 - p.pivotLeftPct / 100) : price * (1 + p.pivotLeftPct / 100);
      pivotLeft = isLong ? Math.max(pivotLeft, cand) : Math.min(pivotLeft, cand);
    }

    // Phase 3: impulse validation — tighten pivotLeft ONLY on a fresh impulse trigger.
    if (Number.isFinite(pivotRight) && Number.isFinite(impulseVal)) {
      const prDistPct = Math.abs(price - pivotRight) / price * 100;
      const ivConditionMet = prDistPct >= 0.05 && (isLong ? (pivotRight >= impulseVal) : (pivotRight <= impulseVal));
      if (ivConditionMet) {
        if (!impulseTriggered) {
          impulseTriggered = true;
          const oldPL = pivotLeft;
          const newPR = isLong ? price * (1 + p.pivotRightPct / 100) : price * (1 - p.pivotRightPct / 100);
          impulseVal = isLong ? newPR * (1 + p.impulseVPct / 100) : newPR * (1 - p.impulseVPct / 100);
          const newPL = isLong ? price * (1 - p.pivotLeftPct / 100) : price * (1 + p.pivotLeftPct / 100);
          pivotLeft = isLong ? Math.max(oldPL, newPL) : Math.min(oldPL, newPL); // monotonic tighten
        }
      } else {
        impulseTriggered = false; // price left IV zone → re-arm (tick parity)
      }
    }
  }
  const last = samples[samples.length - 1].p;
  const lastPx = Number.isFinite(last) ? last : entry;
  return { exitReason: 'END', exitPrice: lastPx, pnlPct: pnlAt(lastPx) };
}

module.exports = {
    attach,
    attachActive,
    applyMlParams,
    tick,
    detach,
    getState,
    getAllStates,
    DSL_DEFAULTS,
    DSL_PRESETS,
    getPreset,
    simulate,
    simulateMlPath,
};
