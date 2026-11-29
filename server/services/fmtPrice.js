'use strict';
// [2026-11-29] Pret pentru OCHI (mesaje), nu pentru calcule: zecimale dupa marime. Nu arunca niciodata.
function fmtPrice(v) {
    const n = Number(v);
    if (v == null || !Number.isFinite(n)) return '—';
    const a = Math.abs(n);
    return n.toFixed(a >= 100 ? 2 : a >= 1 ? 4 : 5);
}
module.exports = { fmtPrice };
