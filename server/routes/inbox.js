'use strict';
// [2026-12-04] b471 — căsuța de mesaje (plicul din antet).
//   GET  /api/inbox            mesajele contului + numărul de necitite
//   POST /api/inbox/read       { ids: [..] } sau { all: true }
//   POST /api/inbox/broadcast  (admin, doar pe domeniul de admin) { title, body, kind?, link?, userId? }
const express = require('express');
const inbox = require('../services/inbox');

const router = express.Router();

function _requireAuth(req, res, next) {
    if (!req.user || !req.user.id) return res.status(401).json({ ok: false, error: 'Authentication required' });
    next();
}
function _requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin only' });
    next();
}

router.get('/', _requireAuth, (req, res) => {
    try { res.json({ ok: true, ...inbox.list(req.user.id, req.query.limit) }); }
    catch (_) { res.status(500).json({ ok: false, error: 'inbox unavailable' }); }
});

router.post('/read', _requireAuth, (req, res) => {
    const b = req.body || {};
    try {
        const n = inbox.markRead(req.user.id, b.all === true ? 'all' : b.ids);
        res.json({ ok: true, marked: n, unread: inbox.list(req.user.id, 1).unread });
    } catch (_) { res.status(500).json({ ok: false, error: 'inbox unavailable' }); }
});

router.post('/broadcast', _requireAuth, _requireAdmin, (req, res) => {
    const b = req.body || {};
    const kind = b.kind === 'update' ? 'update' : 'announcement';
    // [b473] destinatar: toti (implicit), un id de cont sau o adresa de email
    let to = b.userId == null || b.userId === '' ? null : b.userId;
    if (b.email) {
        const u = require('../services/database').findUserByEmail(String(b.email).toLowerCase().trim());
        if (!u) return res.status(404).json({ ok: false, error: 'No account with that email' });
        to = u.id;
    }
    const id = inbox.post({ userId: to, kind, title: b.title, body: b.body, link: b.link, createdBy: req.user.id });
    if (!id) return res.status(400).json({ ok: false, error: 'title required (max 120), body max 2000' });
    try { require('../services/database').auditLog(req.user.id, 'INBOX_BROADCAST', { id, kind, to: to || 'all' }, req.ip); } catch (_) { /* */ }
    res.json({ ok: true, id });
});

module.exports = router;
