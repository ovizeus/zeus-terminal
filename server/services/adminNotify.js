'use strict';
// [2026-11-29] b448 — instiintari catre admin pe Telegram (adminul nu se mai vede in aplicatia
// principala, deci nu mai exista bulina acolo). Fara text de mesaj si fara email intreg; cu plafon,
// ca un val de boti sa nu umple telefonul. Nu arunca niciodata.
const HOUR = 3600_000;
const MAX_REQUESTS_PER_HOUR = 5;
const SUPPORT_EVERY_MS = 600_000;

let _requests = [];
const _support = new Map();

const _mask = (email) => { const [u, d] = String(email || '').split('@'); return (u ? u[0] : '?') + '***@' + (d || '?'); };

function _send(text, skipUid) {
    try {
        const telegram = require('./telegram');
        for (const uid of require('./database').getAdminUserIds()) {
            if (uid !== skipUid) void telegram.sendToUser(uid, text);
        }
    } catch (_) { /* instiintarea nu opreste niciodata cererea */ }
}

/** details: { ip, ua, country } — merg doar in emailul catre admin (b449). */
function newAccountRequest(email, now = Date.now(), details = {}) {
    _requests = _requests.filter((t) => now - t < HOUR);
    if (_requests.length >= MAX_REQUESTS_PER_HOUR) return;
    _requests.push(now);
    const last = _requests.length === MAX_REQUESTS_PER_HOUR ? '\nMore requests in the next hour will not be announced.' : '';
    _send('👤 New account request\n' + _mask(email) + '\nDetails sent by email. Review it in the admin panel.' + last);
    _mail({ email, at: now, ip: details.ip, ua: details.ua, country: details.country });
}

function _mail(data) {
    try {
        const db = require('./database');
        const mails = require('./accountEmails');
        for (const uid of db.getAdminUserIds()) {
            const admin = db.findUserById(uid);
            if (admin && admin.email) void mails.sendAccountEmail('admin_new_request', admin.email, { data });
        }
    } catch (_) { /* emailul nu opreste niciodata cererea */ }
}

function supportMessage(fromUserId, now = Date.now()) {
    if (now - (_support.has(fromUserId) ? _support.get(fromUserId) : -Infinity) < SUPPORT_EVERY_MS) return;
    _support.set(fromUserId, now);
    _send('💬 New support message from user #' + fromUserId + '\nReply in the admin panel.', fromUserId);
}

module.exports = { newAccountRequest, supportMessage };
