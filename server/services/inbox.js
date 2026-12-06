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

/** [b531] Șterge mesaje doar pentru acest cont: o listă de id-uri sau 'read' (toate cele citite). */
function remove(userId, ids, now = Date.now()) {
    const uid = Number(userId);
    if (!Number.isInteger(uid) || uid < 1) return 0;
    if (ids === 'read') return _db().inboxDeleteRead(uid, now);
    const clean = (Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 200);
    return clean.length ? _db().inboxDelete(uid, clean, now) : 0;
}

// [b531] Mesajul de bun venit (cerut de operator, textul aprobat de el pe 6 dec): o singură dată,
// la prima intrare, DOAR pentru conturile făcute din ziua lansării încoace (cele vechi nu-l primesc).
// Dacă omul îl șterge, nu mai revine (căutăm mesajul, nu randul de citire).
const WELCOME_SINCE = '2026-12-06 00:00:00';
const WELCOME_TITLE = 'Welcome to Zeus Terminal';
const WELCOME_BODY = [
    'Zeus is a crypto futures trading terminal. It reads the market for you, opens and protects trades automatically, and shows you why it does what it does.',
    '',
    'WHAT YOU CAN SEE',
    '• Chart: live candles, order book, your own drawings, and Zeus indicators (ARACHNE trendlines, PULSAR, flow indicators).',
    '• Signals, MTF, Quant, Metrics: the market read across timeframes, in plain numbers.',
    '• LIQ MAP, Liquidations, PREDICT: where liquidations happened and where they are likely to come next.',
    "• OMEGA: Zeus's brain. It tells you what it sees in the market and you can ask it questions.",
    '• Markets & News: top coins, stocks, gold and oil, plus the news that moved the price.',
    '',
    'WHAT YOU CAN TRADE (with full access)',
    '• AutoTrade: the engine runs on our server and keeps trading even when your phone is off. Every trade gets a Stop-Loss and a Take-Profit.',
    '• DSL: a stop that follows the price and locks in profit.',
    '• ARES: a separate engine with its own rules.',
    '• Zeus Grid: buys low and sells high inside a price range. Try it first with Run simulation.',
    '• Manual Trade: your own orders, with the same protection.',
    '• Journal, PnL Lab, Post-Mortem: every trade explained afterwards.',
    '',
    'DEMO, TESTNET, LIVE',
    'Start on DEMO: virtual money and real prices, nothing to lose. LIVE trades your real money on Binance, Bybit or Gate.io with your own API keys. Zeus never holds your money and never asks for withdrawal permission.',
    '',
    'YOUR ACCOUNT',
    "New accounts start with view access, so you can explore everything. Trading tools are enabled by the team. You'll get a message here when that happens.",
    'Protect your account in Settings: PIN, passkey, 2FA, Telegram alerts.',
    '',
    'Questions? Ask OMEGA or write to Support.',
].join('\n');

/** Pune mesajul de bun venit dacă acest cont e nou și nu l-a primit. Întoarce true doar când l-a pus acum. */
function ensureWelcome(user) {
    const uid = Number(user && user.id);
    if (!Number.isInteger(uid) || uid < 1) return false;
    const created = String((user && user.created_at) || '');
    if (!created || created < WELCOME_SINCE) return false;
    if (_db().inboxHasPersonalTitle(uid, WELCOME_TITLE)) return false;
    return !!post({ userId: uid, kind: 'account', title: WELCOME_TITLE, body: WELCOME_BODY, link: 'support' });
}

module.exports = { post, list, markRead, remove, ensureWelcome, WELCOME_TITLE, WELCOME_SINCE, KINDS, LINKS, MAX_TITLE, MAX_BODY };
