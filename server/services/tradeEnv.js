'use strict';
// [2026-12-04] b470 — jurnal si contoare pe MEDIU: DEMO / LIVE (bani reali) / TESTNET.
// Cerut si aprobat de operator (30 nov): „fiecare cu jurnalul din starea care e: demo, live, testnet".
// Pana acum tot ce rula cu engineMode='live' se aduna la LIVE, inclusiv rularile pe TESTNET din apr–aug
// (258 tranzactii, −2755 $), care apareau pe contul real ca si cum ar fi fost bani reali.

// Primul cont pe bani reali: trecerea DEMO → LIVE a operatorului, 30 nov 2026 03:09 UTC. Orice
// tranzactie „live" fara mediu notat, inchisa inainte de clipa asta, a fost pe testnet (confirmat de el).
const LIVE_REAL_EPOCH_MS = Date.UTC(2026, 10, 30, 3, 9, 0);

const ZERO_LIVE = () => ({ entries: 0, exits: 0, pnl: 0, wins: 0, losses: 0, blocked: 0, errors: 0 });

/** 'DEMO' | 'LIVE' | 'TESTNET' pentru o tranzactie din at_closed (d = JSON-ul ei). */
function classifyTradeEnv(d, closedAtMs) {
    const mode = d && d.mode ? String(d.mode) : 'demo';
    const env = d && d.env ? String(d.env).toUpperCase() : '';
    if (mode !== 'live') return 'DEMO';
    if (env === 'REAL') return 'LIVE';
    if (env === 'TESTNET') return 'TESTNET';
    const t = Number(closedAtMs || (d && d.closeTs) || 0);
    if (!Number.isFinite(t) || t <= 0) return 'TESTNET';
    return t < LIVE_REAL_EPOCH_MS ? 'TESTNET' : 'LIVE';
}

/** Mutare unica: contoarele „live" vechi devin TESTNET, LIVE porneste de la zero. Pura. */
function splitLegacyLiveStats(saved) {
    if (saved && saved.liveStatsSplitV1 === true) {
        return { liveStats: saved.liveStats || ZERO_LIVE(), testnetStats: saved.testnetStats || ZERO_LIVE(), migrated: false };
    }
    const old = (saved && saved.liveStats) || ZERO_LIVE();
    return { liveStats: ZERO_LIVE(), testnetStats: { ...ZERO_LIVE(), ...old }, migrated: true };
}

/** Unde se numara o tranzactie live: in TESTNET daca a rulat pe testnet, altfel in LIVE. */
function liveBucket(us, env) {
    if (String(env || '').toUpperCase() === 'TESTNET') {
        if (!us.testnetStats) us.testnetStats = ZERO_LIVE();
        return us.testnetStats;
    }
    if (!us.liveStats) us.liveStats = ZERO_LIVE();
    return us.liveStats;
}

/**
 * [b472] Corectie unica dupa mutarea b470: mutarea luase TOT contorul vechi la TESTNET, inclusiv
 * tranzactiile REALE inchise dupa pornirea contului real (30 nov: BTCUSDT SHORT +6,88 $, preluata EXTERNAL).
 * Din randurile at_closed live inchise dupa LIVE_REAL_EPOCH_MS care sunt LIVE, mutam inapoi in liveStats
 * iesirile, PnL-ul, castigurile/pierderile si intrarile deschise de Zeus (nu cele preluate EXTERNAL).
 * Pura: primeste randurile {data, closed_at_ms}, intoarce contoarele noi.
 */
function correctSplitFromClosed(liveStats, testnetStats, rows) {
    const live = { ...ZERO_LIVE(), ...(liveStats || {}) };
    const tn = { ...ZERO_LIVE(), ...(testnetStats || {}) };
    const mv = { entries: 0, exits: 0, pnl: 0, wins: 0, losses: 0 };
    for (const r of rows || []) {
        const d = r && r.data;
        if (!d || classifyTradeEnv(d, r.closedAtMs) !== 'LIVE') continue;
        if (String(d.closeReason || '').startsWith('ENTRY_FAILED')) continue;
        const pnl = Number(d.closePnl) || 0;
        mv.exits++; mv.pnl += pnl;
        if (pnl > 0) mv.wins++; else if (pnl < 0) mv.losses++;
        if (!(d.live && d.live.status === 'EXTERNAL')) mv.entries++;
    }
    const take = (k) => Math.max(0, Math.min(tn[k], mv[k]));
    for (const k of ['entries', 'exits', 'wins', 'losses']) { const n = take(k); tn[k] -= n; live[k] += n; }
    tn.pnl = +(tn.pnl - mv.pnl).toFixed(2);
    live.pnl = +(live.pnl + mv.pnl).toFixed(2);
    return { liveStats: live, testnetStats: tn, moved: mv };
}

module.exports = { LIVE_REAL_EPOCH_MS, ZERO_LIVE, classifyTradeEnv, splitLegacyLiveStats, liveBucket, correctSplitFromClosed };
