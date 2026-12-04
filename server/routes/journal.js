// Zeus Terminal — Journal API
// Reads closed trades from SQLite at_closed table (source of truth)
'use strict';

const { Router } = require('express');
// [b470] DEMO / LIVE (bani reali) / TESTNET pe fiecare tranzactie
const tradeEnv = require('../services/tradeEnv');
function _closedMs(r, d) { const t = Number(d && d.closeTs); if (Number.isFinite(t) && t > 0) return t; const p = Date.parse(String(r && r.closed_at || '').replace(' ', 'T') + 'Z'); return Number.isFinite(p) ? p : 0; }
const db = require('../services/database');
const router = Router();

// GET /api/journal?limit=100&offset=0&mode=demo|live&side=LONG|SHORT&from=2026-01-01&to=2026-12-31
router.get('/', (req, res) => {
    try {
        const userId = req.user.id;
        const limit = Math.min(parseInt(req.query.limit, 10) || 100, 500);
        const offset = parseInt(req.query.offset, 10) || 0;

        // Read all closed trades for this user
        const rows = db.journalGetClosed(userId, limit, offset);
        const total = db.journalCountClosed(userId);

        // Parse JSON data and apply filters
        let trades = rows.map(r => {
            try {
                const d = JSON.parse(r.data);
                return {
                    seq: d.seq,
                    symbol: d.symbol,
                    side: d.side,
                    mode: d.mode || 'demo',
                    entryPrice: d.price,
                    exitPrice: d.closePnl != null ? _calcExitPrice(d) : null,
                    size: d.size,
                    margin: d.margin,
                    leverage: d.lev,
                    sl: d.sl,
                    tp: d.tp,
                    pnl: d.closePnl || 0,
                    exitReason: d.closeReason || d.status || '—',
                    openTs: d.ts,
                    closeTs: d.closeTs,
                    holdMs: d.closeTs && d.ts ? d.closeTs - d.ts : 0,
                    tier: d.tier,
                    confluence: d.confluence,
                    // [2026-11-16] Scorul SERVERULUI la intrare (jurnalul creierului il arata langa
                    // confluenta din cockpit; cele doua pot diferi).
                    serverScore: Number.isFinite(Number(d.confluenceScore)) ? Number(d.confluenceScore) : null,
                    regime: d.regime,
                    closedAt: r.closed_at,
                    isLive: !!(d.live && d.live.status && d.live.status !== 'ERROR'),
                    liveAvgPrice: d.live ? d.live.avgPrice : null,
                    // [Phase 12.A — Batch G] Exchange + env snapshot captured at open.
                    // Null on legacy rows (pre-Batch-G) — callers must handle.
                    exchange: d.exchange || null,
                    env: d.env || null,
                    envClass: tradeEnv.classifyTradeEnv(d, _closedMs(r, d)),
                    // [JOURNAL SPLIT 2026-06-05] AT vs MANUAL classification —
                    // previously stored on (most) rows but NEVER returned, so the
                    // UI could not separate the journals after a refresh.
                    autoTrade: d.autoTrade === true,
                    sourceMode: d.sourceMode || null,
                };
            } catch (_) { return null; }
        }).filter(Boolean);

        // Server-side filters
        const { mode, side, from, to, source } = req.query;
        // [G3 2026-06-06] Failed entries (no exchange exposure, PnL=0) are kept
        // in at_closed for forensics but hidden from the journal by default —
        // 32 ENTRY_FAILED_* rows drowned the real trades on 06-06. Opt back in
        // with ?includeFailed=1.
        if (req.query.includeFailed !== '1') {
            trades = trades.filter(t => !String(t.exitReason || '').startsWith('ENTRY_FAILED'));
        }
        if (mode) trades = trades.filter(t => t.mode === mode);
        // [b470] ?env=DEMO|LIVE|TESTNET — jurnalul fiecarui mediu, separat
        const envQ = String(req.query.env || '').toUpperCase();
        if (envQ === 'DEMO' || envQ === 'LIVE' || envQ === 'TESTNET') trades = trades.filter(t => t.envClass === envQ);
        if (side) trades = trades.filter(t => t.side === side);
        // [JOURNAL SPLIT 2026-06-05] ?source=at → only AT trades; ?source=manual
        // → only manual/unclassified (mirrors the client bucket rule
        // `autoTrade !== true` so the two journals partition cleanly).
        if (source === 'at') trades = trades.filter(t => t.autoTrade === true);
        else if (source === 'manual') trades = trades.filter(t => t.autoTrade !== true);
        if (from) {
            const fromTs = new Date(from).getTime();
            trades = trades.filter(t => t.openTs >= fromTs);
        }
        if (to) {
            const toTs = new Date(to).getTime() + 86400000; // end of day
            trades = trades.filter(t => t.openTs < toTs);
        }

        // [2026-11-20] Ce a retinut SERVERUL la intrare (brain_decisions legat prin seq):
        // increderea, scorul, regimul, portile, profilul. Jurnalul creierului le arata si
        // pentru tranzactiile intrate cu telefonul inchis (inainte: „—" peste tot).
        try {
            const seqs = trades.map(t => Number(t.seq)).filter(Number.isFinite);
            if (seqs.length) {
                const RC = require('../services/radarCapture');
                const meta = new Map();
                for (const r of db.bdMetaBySeqs(userId, seqs)) {
                    let d = null; try { d = JSON.parse(r.data); } catch (_) { continue; }
                    meta.set(Number(r.linked_seq), {
                        conf: Number.isFinite(+d.confScore) ? +d.confScore : null,
                        finalConf: Number.isFinite(+d.finalConfidence) ? +d.finalConfidence : null,
                        regime: d.regime || null, tier: d.finalTier || null,
                        gates: RC.gatesFrom(Array.isArray(d.gateReasons) ? d.gateReasons : []),
                        trendBias: d.trendBias || null, volatility: d.volatilityState || null,
                    });
                }
                for (const t of trades) { const m = meta.get(Number(t.seq)); if (m) t.entryMeta = m; }
            }
        } catch (_) { /* fara meta: randurile raman cum erau */ }

        // Stats
        const wins = trades.filter(t => t.pnl > 0);
        const losses = trades.filter(t => t.pnl < 0);
        const totalPnl = trades.reduce((s, t) => s + t.pnl, 0);
        const avgHoldMs = trades.length > 0 ? trades.reduce((s, t) => s + t.holdMs, 0) / trades.length : 0;

        res.json({
            ok: true,
            trades,
            total,
            stats: {
                count: trades.length,
                wins: wins.length,
                losses: losses.length,
                winRate: trades.length > 0 ? +(wins.length / trades.length * 100).toFixed(1) : 0,
                totalPnl: +totalPnl.toFixed(2),
                avgPnl: trades.length > 0 ? +(totalPnl / trades.length).toFixed(2) : 0,
                bestTrade: trades.length > 0 ? +Math.max(...trades.map(t => t.pnl)).toFixed(2) : 0,
                worstTrade: trades.length > 0 ? +Math.min(...trades.map(t => t.pnl)).toFixed(2) : 0,
                avgHoldMs: Math.round(avgHoldMs),
                avgHoldStr: _msToStr(avgHoldMs),
                totalVolume: +trades.reduce((s, t) => s + (t.size || 0), 0).toFixed(2),
            },
        });
    } catch (err) {
        console.error('[JOURNAL] Error:', err.message);
        res.status(500).json({ ok: false, error: 'Failed to load journal' });
    }
});

// GET /api/journal/stats — summary only (lightweight)
router.get('/stats', (req, res) => {
    try {
        const userId = req.user.id;
        const rows = db.journalGetClosed(userId, 500, 0);
        const trades = rows.map(r => {
            try { const d = JSON.parse(r.data); d._envClass = tradeEnv.classifyTradeEnv(d, _closedMs(r, d)); return d; } catch (_) { return null; }
        }).filter(Boolean);

        // [b470] trei medii separate; „live" = doar bani reali
        const demo = trades.filter(t => t._envClass === 'DEMO');
        const live = trades.filter(t => t._envClass === 'LIVE');
        const testnet = trades.filter(t => t._envClass === 'TESTNET');

        res.json({
            ok: true,
            demo: _calcStats(demo),
            live: _calcStats(live),
            testnet: _calcStats(testnet),
            all: _calcStats(trades),
        });
    } catch (err) {
        res.status(500).json({ ok: false, error: err.message });
    }
});

function _calcStats(trades) {
    const wins = trades.filter(t => (t.closePnl || 0) > 0);
    const losses = trades.filter(t => (t.closePnl || 0) < 0);
    const totalPnl = trades.reduce((s, t) => s + (t.closePnl || 0), 0);
    return {
        count: trades.length,
        wins: wins.length,
        losses: losses.length,
        winRate: trades.length > 0 ? +(wins.length / trades.length * 100).toFixed(1) : 0,
        totalPnl: +totalPnl.toFixed(2),
        avgPnl: trades.length > 0 ? +(totalPnl / trades.length).toFixed(2) : 0,
    };
}

function _calcExitPrice(d) {
    if (d.live && d.live.avgPrice && d.closeReason !== d.status) return d.live.avgPrice;
    if (d.closePnl != null && d.price && d.size && d.lev) {
        // Reverse PnL formula: pnl = (exit - entry) / entry * size * lev (LONG)
        const dir = d.side === 'LONG' ? 1 : -1;
        const exit = d.price * (1 + dir * d.closePnl / (d.size * d.lev));
        return +exit.toFixed(2);
    }
    return null;
}

function _msToStr(ms) {
    if (ms < 60000) return Math.round(ms / 1000) + 's';
    if (ms < 3600000) return Math.round(ms / 60000) + 'm';
    if (ms < 86400000) return +(ms / 3600000).toFixed(1) + 'h';
    return +(ms / 86400000).toFixed(1) + 'd';
}

// PUT /api/journal/:seq/annotate — save notes, tags, rating on a closed trade
router.put('/:seq/annotate', (req, res) => {
    try {
        const userId = req.user.id;
        const seq = parseInt(req.params.seq, 10);
        if (!Number.isFinite(seq) || seq <= 0) return res.status(400).json({ ok: false, error: 'Invalid seq' });
        const { notes, tags, rating } = req.body;
        if (rating != null && (rating < 0 || rating > 5)) return res.status(400).json({ ok: false, error: 'Rating must be 0-5' });
        if (tags && !Array.isArray(tags)) return res.status(400).json({ ok: false, error: 'Tags must be an array' });
        if (notes && typeof notes !== 'string') return res.status(400).json({ ok: false, error: 'Notes must be a string' });
        if (notes && notes.length > 2000) return res.status(400).json({ ok: false, error: 'Notes too long (max 2000 chars)' });
        if (tags && tags.length > 20) return res.status(400).json({ ok: false, error: 'Too many tags (max 20)' });
        const cleanTags = tags ? tags.filter(t => typeof t === 'string').map(t => t.trim().substring(0, 50)) : [];
        db.saveAnnotation(seq, userId, notes || '', cleanTags, rating || 0);
        res.json({ ok: true });
    } catch (err) {
        res.status(500).json({ ok: false, error: err.message });
    }
});

// GET /api/journal/:seq/annotate — get annotation for a trade
router.get('/:seq/annotate', (req, res) => {
    try {
        const userId = req.user.id;
        const seq = parseInt(req.params.seq, 10);
        if (!Number.isFinite(seq) || seq <= 0) return res.status(400).json({ ok: false, error: 'Invalid seq' });
        const annotation = db.getAnnotation(seq, userId);
        res.json({ ok: true, annotation: annotation || { notes: '', tags: [], rating: 0 } });
    } catch (err) {
        res.status(500).json({ ok: false, error: err.message });
    }
});

// GET /api/journal/annotations — all annotations for current user
router.get('/annotations/all', (req, res) => {
    try {
        const annotations = db.getAnnotationsByUser(req.user.id);
        const map = {};
        annotations.forEach(a => { map[a.seq] = { notes: a.notes, tags: a.tags, rating: a.rating }; });
        res.json({ ok: true, annotations: map });
    } catch (err) {
        res.status(500).json({ ok: false, error: err.message });
    }
});

// POST /api/journal/report — client reports a closed trade (demo/live/testnet)
// Inserts into at_closed so Full Journal shows all trades from all sources
router.post('/report', (req, res) => {
    try {
        const userId = req.user.id;
        if (!userId) return res.status(400).json({ ok: false, error: 'bad user id' });

        const t = req.body;
        if (!t || !t.id || !t.side || !t.sym) {
            return res.status(400).json({ ok: false, error: 'missing required fields (id, side, sym)' });
        }

        const seq = Number(t.id);
        if (!Number.isFinite(seq) || seq <= 0) {
            return res.status(400).json({ ok: false, error: 'invalid trade id' });
        }

        // Map client trade format → at_closed data JSON (matches GET /api/journal parser)
        const data = {
            seq,
            // [OWNERLESS BLOB FIX 2026-11-01] The owner belongs IN the object, not
            // only in the row's user_id column. b297 had to make the directional
            // guard fail-closed because 521 at_closed rows carried user_id=1 on the
            // row and nothing in the JSON, and the writer could not be identified:
            // it is this handler. _findSameModeOpposite and the [C5] load guard both
            // read the owner off the OBJECT, so an ownerless blob is invisible to
            // one and unloadable by the other. Always the SESSION user — a client
            // that puts a userId in the payload is never believed.
            userId: Number(userId),
            symbol: String(t.sym || ''),
            side: String(t.side || ''),
            mode: String(t.mode || 'demo'),
            price: Number(t.entry) || 0,
            size: Number(t.size) || 0,
            margin: Number(t.size) || 0,
            lev: Number(t.lev) || 1,
            sl: Number(t.sl) || 0,
            tp: Number(t.tp) || 0,
            closePnl: Number(t.pnl) || 0,
            closeReason: String(t.reason || 'Manual'),
            ts: Number(t.openTs) || seq,
            closeTs: Number(t.closedAt) || Date.now(),
            regime: t.regime || '—',
            confluence: Number(t.alignmentScore) || null,
            tier: t.tier || null,
            status: 'CLOSED',
            // [Phase 12.A — Batch G] Preserve exchange + env snapshot when client
            // reports (demo/live manual). Strict whitelist — no fake defaults.
            exchange: (t.exchange === 'binance' || t.exchange === 'bybit' || t.exchange === 'gate') ? t.exchange : null, // [b483] + gate
            env: (t.env === 'DEMO' || t.env === 'TESTNET' || t.env === 'REAL') ? t.env : null,
            // [JOURNAL SPLIT 2026-06-05] THE FIX — this endpoint silently DROPPED
            // the AT/manual classification: 1,982/2,600 at_closed rows (76%) had
            // no autoTrade field, so client-AT closes (the demo engine runs
            // client-side and reports here with autoTrade:true) landed in the
            // MANUAL journal bucket (`autoTrade !== true`). Strict whitelist.
            autoTrade: t.autoTrade === true,
            sourceMode: (t.sourceMode === 'auto' || t.sourceMode === 'manual' || t.sourceMode === 'paper')
                ? t.sourceMode
                : (t.autoTrade === true ? 'auto' : 'manual'),
        };

        db.atInsertClosed(seq, JSON.stringify(data), userId);
        res.json({ ok: true });
    } catch (err) {
        console.error('[JOURNAL] Report error:', err.message);
        res.status(500).json({ ok: false, error: 'Failed to save trade' });
    }
});

module.exports = router;
