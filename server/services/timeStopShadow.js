// server/services/timeStopShadow.js
// [b523 2026-12-06] UMBRA time-stop + marcajul „SL nemutat" (aprobat de operator 6 dec).
//
// Auditul din 6 dec: 294 de pierderi pe DEMO (−15.193$ in 7 zile) n-au mers NICIODATA
// peste +0,3% → intrarea merge imediat contra, iar DSL-ul nu apuca sa mute stopul.
// Intrebarea: daca la 10 / 20 / 30 de minute dupa intrare pozitia n-a fost niciodata
// pe plus cel putin +0,1% si am fi inchis-o atunci, cat am fi castigat sau pierdut
// fata de ce s-a intamplat de fapt?
//
// La fiecare prag (primul tick dupa N minute) se noteaza in `pos._tsShadow[N]`:
//   mfePct  = cel mai bun plus atins pana atunci (%), din _minPrice/_maxPrice
//   cut     = mfePct < 0,1 → time-stop-ul ar fi inchis pozitia
//   price, pnlPct, pnl = pretul si PnL-ul brut ($, aceeasi formula ca DSL_PL) daca s-ar fi inchis atunci
// La inchidere `_tsShadow` ajunge in at_closed odata cu pozitia (ca _beShadow, b419);
// comparatia cu `closePnl` se face in raport.
//
// dslMark(state): la inchidere, daca DSL-ul a mutat vreodata stopul (phaseChanges > 0).
// Camp NOU in jurnal (dslSlMoved) — closeReason ramane neschimbat.
//
// NU inchide nimic, NU muta stopul. Doar masuratori, la toate pozitiile, la toate conturile.
'use strict';

const CHECKPOINTS_MIN = Object.freeze([10, 20, 30]);
const MFE_MIN_PCT = 0.1;

function _movePct(side, entry, price) {
    return side === 'SHORT' ? (entry - price) / entry * 100 : (price - entry) / entry * 100;
}

/** Noteaza pragurile de timp trecute. Pur pe `pos._tsShadow`; pos._minPrice/_maxPrice sunt deja actualizate. */
function track(pos, price, nowTs) {
    if (!pos) return;
    const entry = +pos.price, openTs = +pos.ts, now = +nowTs || Date.now();
    if (!(entry > 0) || !(openTs > 0) || !Number.isFinite(price) || price <= 0) return;
    const ageMin = (now - openTs) / 60000;
    if (ageMin < CHECKPOINTS_MIN[0]) return;
    const best = pos.side === 'SHORT' ? (+pos._minPrice || price) : (+pos._maxPrice || price);
    const mfePct = Math.max(0, _movePct(pos.side, entry, best));
    const pnlPct = _movePct(pos.side, entry, price);
    const notional = (+pos.size || 0) * (+pos.lev || 0);
    for (const m of CHECKPOINTS_MIN) {
        if (ageMin < m) break;
        const st = pos._tsShadow || (pos._tsShadow = {});
        const k = String(m);
        if (st[k]) continue;
        st[k] = {
            at: now,
            price,
            mfePct: +mfePct.toFixed(4),
            pnlPct: +pnlPct.toFixed(4),
            pnl: +(pnlPct / 100 * notional).toFixed(2),
            cut: mfePct < MFE_MIN_PCT,
        };
    }
}

/** La inchidere: a mutat DSL-ul stopul vreodata? null = pozitia n-avea DSL. */
function dslMark(dslState) {
    if (!dslState || !Number.isFinite(+dslState.phaseChanges)) return { dslSlMoved: null, dslPhaseChanges: null };
    const n = +dslState.phaseChanges;
    return { dslSlMoved: n > 0, dslPhaseChanges: n };
}

module.exports = { CHECKPOINTS_MIN, MFE_MIN_PCT, track, dslMark };
