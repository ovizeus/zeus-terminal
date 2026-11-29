'use strict';
// [2026-11-29] b457 — acceptarea riscului inainte de chei de bursa REALE.
// Operatorul lasa prieteni cu acces complet sa tranzactioneze cu bani reali; inainte de prima cheie reala
// omul accepta explicit riscul (Termeni, sectiunea 2.5). Dovada sta in `live_risk_acceptances`
// (versiune, ora, IP, bursa) si NU se sterge odata cu jurnalul de audit. Adminul (operatorul) nu e intrebat.
// Daca dovada nu poate fi citita/scrisa, refuza: fara ea nu se pun chei reale.

/** Aceeasi versiune ca termenii acceptati la inscriere (login.html si LoginPage.tsx). */
const VERSION = '2026-11-29-v2.0';

function check(userId, accepted, ip, exchange) {
    try {
        const db = require('./database');
        const user = db.findUserById(userId);
        if (user && user.role === 'admin') return { ok: true, admin: true };
        if (db.liveRiskGet(userId, VERSION)) return { ok: true };
        if (accepted !== VERSION) return { ok: false, version: VERSION };
        db.liveRiskRecord(userId, VERSION, String(ip || '').slice(0, 64), String(exchange || '').slice(0, 20), Date.now());
        return { ok: true, recorded: true };
    } catch (_) {
        return { ok: false, version: VERSION };
    }
}

module.exports = { check, VERSION };
