'use strict';
// [2026-12-04] b471 — căsuța de mesaje din antet (plicul), ca la aplicațiile profesionale.
// Cerut de operator: „plic de mesaje nu avem — o modificare, o știre etc.". Mesajele stau pe SERVER,
// pe cont: aceleași pe telefon și pe PC. Tipuri:
//   update        noutăți / versiuni noi (global)
//   announcement  anunț trimis de admin (global sau unui cont)
//   account       ceva despre contul tău (securitate, aprobare)
//   support       a răspuns suportul (cu legătură spre fereastra de suport)
// user_id NULL = pentru toți. Textele sunt în engleză (regula: UI în engleză).

const KINDS = new Set(['update', 'announcement', 'account', 'support']);
const MAX_TITLE = 120;
const MAX_BODY = 2000;
const LINKS = new Set(['', 'support', 'journal', 'settings', 'news', 'markets']);

function _db() { return require('./database'); }

function _clean(s, max) {
    return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

/** Adaugă un mesaj. userId null = pentru toți. Întoarce id-ul sau null dacă datele nu sunt bune. */
function post({ userId = null, kind, title, body = '', link = '', createdBy = null, now = Date.now() } = {}) {
    if (!KINDS.has(kind)) return null;
    const t = _clean(title, MAX_TITLE);
    if (!t) return null;
    const l = LINKS.has(String(link || '')) ? String(link || '') : '';
    const uid = userId == null ? null : Number(userId);
    if (uid != null && (!Number.isInteger(uid) || uid < 1)) return null;
    return _db().inboxInsert(uid, kind, t, _clean(body, MAX_BODY), l, now, createdBy == null ? null : Number(createdBy));
}

/** Mesajele unui cont (ale lui + cele globale), cele mai noi primele, cu „citit" și numărul de necitite. */
function list(userId, limit = 50) {
    const uid = Number(userId);
    if (!Number.isInteger(uid) || uid < 1) return { items: [], unread: 0 };
    const lim = Math.max(1, Math.min(100, Number(limit) || 50));
    const rows = _db().inboxList(uid, lim);
    const items = rows.map((r) => ({
        id: r.id, kind: r.kind, title: r.title, body: r.body || '', link: r.link || '',
        createdAt: r.created_at, read: !!r.read_at, global: r.user_id == null,
    }));
    return { items, unread: _db().inboxUnreadCount(uid) };
}

/** Marchează ca citite: o listă de id-uri sau 'all'. */
function markRead(userId, ids, now = Date.now()) {
    const uid = Number(userId);
    if (!Number.isInteger(uid) || uid < 1) return 0;
    if (ids === 'all') return _db().inboxMarkAllRead(uid, now);
    const clean = (Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 200);
    return clean.length ? _db().inboxMarkRead(uid, clean, now) : 0;
}

module.exports = { post, list, markRead, KINDS, LINKS, MAX_TITLE, MAX_BODY };
