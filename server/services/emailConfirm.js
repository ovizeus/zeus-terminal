'use strict';
// [2026-11-29] b450 — confirmarea adresei la inscriere. Link cu cheie de 32 de octeti, valabil 24 h, o
// singura folosire; in baza sta doar amprenta. Cheia e in fragmentul adresei (#t=), deci nu ajunge in
// jurnalele de acces. Confirmarea se face la APASAREA butonului de pe pagina, nu la deschidere — altfel
// scanerele de email ar confirma singure.
const crypto = require('crypto');

const TTL_MS = 24 * 3600 * 1000;
const RESEND_MAX = 3, RESEND_WINDOW_MS = 3600 * 1000;

const _db = () => require('./database');
const _hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

/** Fara SMTP nu putem trimite linkul, deci nu cerem confirmarea (altfel nimeni nu mai intra). */
function enabled(env = process.env) {
    return !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

/** Cheie noua (cea veche nu mai merge) + emailul cu linkul. */
function issue(userId, email, details, now = Date.now()) {
    const token = crypto.randomBytes(32).toString('base64url');
    _db().emailTokenPut(userId, _hash(token), now + TTL_MS, JSON.stringify(details || {}));
    const mails = require('./accountEmails');
    void mails.sendAccountEmail('confirm_email', email, { data: { link: mails.appUrl() + '/confirm-email.html#t=' + token } });
}

/** Retrimitere, cel mult 3 pe ora pe cont; pastreaza datele de la inscriere. */
function resend(user, details) {
    if (!require('./authGuard').hit(_db(), 'confirm_mail', user.id, RESEND_MAX, RESEND_WINDOW_MS)) return false;
    const prior = _db().emailTokenByUser(user.id);
    let kept = null;
    try { kept = prior ? JSON.parse(prior.details) : null; } catch (_) { /* */ }
    issue(user.id, user.email, kept || details);
    return true;
}

/** → { userId, details } sau null (inventat, expirat, deja folosit). */
function confirm(token, now = Date.now()) {
    if (typeof token !== 'string' || !token || token.length > 100) return null;
    const row = _db().emailTokenByHash(_hash(token));
    if (!row || row.expires_at < now) return null;
    _db().setEmailConfirmed(row.user_id, true);
    _db().emailTokenDelete(row.user_id);
    let details = {};
    try { details = JSON.parse(row.details) || {}; } catch (_) { /* */ }
    return { userId: row.user_id, details };
}

module.exports = { enabled, issue, resend, confirm, TTL_MS };
