// Zeus Terminal — Session Auth Middleware
// Protects all pages — redirects to /login.html if not authenticated
'use strict';

const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');

// [ZT-AUD-#12 / C10] In-memory cache backed by DB (last_active_at column).
// Survives pm2 restarts so a stolen JWT cannot stay valid indefinitely just
// because the server restarted between misuse attempts.
const _activity = new Map();
const INACTIVITY_TIMEOUT_MS = parseInt(process.env.SESSION_INACTIVITY_MIN, 10) * 60000 || 4 * 3600000; // default 4h
// Throttle DB writes — only persist when delta > N ms (cache absorbs noise).
const ACTIVITY_PERSIST_MIN_MS = 60000;
const _lastPersistedTs = new Map();

// [RT-05] Hourly cleanup of stale in-memory entries (DB column persists).
setInterval(() => {
    const cutoff = Date.now() - INACTIVITY_TIMEOUT_MS;
    for (const [uid, ts] of _activity) {
        if (ts < cutoff) {
            _activity.delete(uid);
            _lastPersistedTs.delete(uid);
        }
    }
}, 3600000);

function _readLastActive(uid) {
    if (_activity.has(uid)) return _activity.get(uid);
    try {
        const db = require('../services/database');
        const ts = db.getLastActiveAt(uid);
        if (ts) {
            _activity.set(uid, ts);
            _lastPersistedTs.set(uid, ts);
            return ts;
        }
    } catch (_) { /* DB not ready */ }
    return null;
}

function _writeLastActive(uid, now) {
    _activity.set(uid, now);
    const lastDb = _lastPersistedTs.get(uid) || 0;
    if ((now - lastDb) >= ACTIVITY_PERSIST_MIN_MS) {
        try {
            const db = require('../services/database');
            db.setLastActiveAt(uid, now);
            _lastPersistedTs.set(uid, now);
        } catch (_) { /* swallow — cache still valid */ }
    }
}

function createSessionAuth(jwtSecret) {
    return function sessionAuth(req, res, next) {
        // Public paths — no auth required
        const publicPaths = [
            '/login.html',
            '/privacy.html',
            '/terms.html',
            '/cookies.html',
            '/support.html',
            '/confirm-email.html',
            '/robots.txt',
            '/auth/',
            '/sw.js',
            '/favicon.ico',
            '/manifest.json',
            '/assets/',
            '/app/assets/',
            '/app/themes.css',
            '/app/favicon.svg',
            '/app/zeus-logo.png',
            '/css/',
            '/js/',
            '/download/',
            // [2026-06-26] APK self-update version manifest — public (non-sensitive version info).
            '/app-version.json',
            // [ZT-AUD-#15] Allow unauthenticated client error reports (so a
            // crash on the login page itself can still be logged).
            '/api/client-error',
            // [2026-11-22] Notificarile pe telefon: sarcina din fundal n-are cookie; ruta isi verifica
            // singura cheia telefonului (X-Zeus-Notify-Token). Doar /pending si /revoke, nu /register.
            '/api/notify/pending',
            '/api/notify/revoke',
            // [OPS-6] Prometheus scrape endpoint — IP-allowlisted at handler
            // level (PROMETHEUS_ALLOW_IPS env, default localhost only).
            '/metrics'
        ];

        const isPublic = publicPaths.some(p => req.path.startsWith(p));
        if (isPublic) return next();

        // Allow internal server requests (reconciliation, etc.) from localhost — limited paths only
        // [SEC-12-β] Restricted to GET method. Previous unrestricted bypass let any
        // process with shell access on VPS POST to /api/migration/flags from
        // localhost without JWT, flipping migration flags as a privilege-escalation
        // path (paired with SEC-12-α tightening admin role check in server.js POST
        // handler). GET-only bypass preserves operator deploy.ps1 health check
        // (curl GET) and any internal monitoring poll, while closing the write path.
        const ip = req.ip || req.connection.remoteAddress || '';
        const isLocal = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
        const localSafePaths = ['/api/status', '/api/metrics', '/api/health', '/api/migration/flags', '/api/dashboard', '/api/sd/health', '/api/diag/liq-feed', '/api/diag/binance-rates'];
        if (isLocal && req.method === 'GET' && localSafePaths.some(p => req.path === p)) return next();

        // Check JWT cookie
        const token = req.cookies && req.cookies.zeus_token;
        if (!token) {
            // API requests get 401, page requests get redirect
            if (req.path.startsWith('/api/')) {
                return res.status(401).json({ error: 'Authentication required' });
            }
            return res.redirect('/login.html');
        }

        try {
            const decoded = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
            req.user = decoded;

            // Ensure req.user.id exists (resolve from DB for legacy tokens without id)
            if (!req.user.id && req.user.email) {
                try {
                    const db = require('../services/database');
                    const u = db.findUserByEmail(req.user.email);
                    if (u) req.user.id = u.id;
                } catch (_) { /* DB not ready yet */ }
            }

            // Check user status — block banned/disabled accounts even with valid token
            // Also verify token_version for session invalidation on password change
            if (req.user.id) {
                try {
                    const db = require('../services/database');
                    const fresh = db.findUserById(req.user.id);
                    if (!fresh || fresh.status !== 'active') {
                        res.clearCookie('zeus_token', { path: '/' });
                        if (req.path.startsWith('/api/')) return res.status(403).json({ error: 'Account suspended' });
                        return res.redirect('/login.html');
                    }
                    // Reject tokens issued before password change.
                    // Use ?? 0 so legacy tokens without tokenVersion claim fail against
                    // DB default (1), forcing re-login instead of silently bypassing.
                    if ((decoded.tokenVersion ?? 0) !== (fresh.token_version ?? 0)) {
                        res.clearCookie('zeus_token', { path: '/' });
                        if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Session expired. Please log in again.' });
                        return res.redirect('/login.html');
                    }
                    // [2026-11-27] Rolul din BAZA, nu din token (tokenul tine rolul de la login, zile intregi:
                    // un admin retrogradat ramanea admin pe rutele care citesc req.user.role).
                    req.user.role = fresh.role || 'user';
                } catch (dbErr) {
                    console.error('[SESSION] DB check failed:', dbErr.message);
                    if (req.path.startsWith('/api/')) return res.status(503).json({ error: 'Service temporarily unavailable' });
                    return res.redirect('/login.html');
                }
            }

            // [2026-11-27] /auth/admin/* NU mai sare peste inactivitate (iesea aici, inainte de verificare).

            // [SENTRY] Tag all errors with authenticated user
            if (req.user.id) {
                try {
                    const Sentry = require('@sentry/node');
                    Sentry.setUser({ id: String(req.user.id), email: req.user.email || undefined });
                } catch (_) {}
            }

            // [ZT-AUD-#12] Inactivity timeout — DB-backed (survives pm2 restart).
            if (req.user.id) {
                const last = _readLastActive(req.user.id);
                const now = Date.now();
                if (last && (now - last) > INACTIVITY_TIMEOUT_MS) {
                    _activity.delete(req.user.id);
                    _lastPersistedTs.delete(req.user.id);
                    res.clearCookie('zeus_token', { path: '/' });
                    const db = require('../services/database');
                    try { db.auditLog(req.user.id, 'INACTIVITY_TIMEOUT', { inactiveMs: now - last }, req.ip); } catch (_) {}
                    if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Session expired due to inactivity' });
                    return res.redirect('/login.html');
                }
                _writeLastActive(req.user.id, now);
            }

            next();
        } catch (err) {
            res.clearCookie('zeus_token', { path: '/' });
            if (req.path.startsWith('/api/')) {
                return res.status(401).json({ error: 'Token expired' });
            }
            return res.redirect('/login.html');
        }
    };
}

function getActiveSessions() {
    const out = [];
    for (const [uid, ts] of _activity) out.push({ userId: uid, lastActive: ts });
    return out;
}

// Reset inactivity tracking for a user (called from /auth/verify-code success).
// Without this, a fresh login is judged against the previous session's stale
// last_active_at — any >4h gap triggers an immediate INACTIVITY_TIMEOUT and
// kicks the user straight back to /login.html.
function resetActivity(userId, ts) {
    if (!userId) return;
    const now = ts || Date.now();
    _activity.set(userId, now);
    _lastPersistedTs.set(userId, now);
    try {
        const db = require('../services/database');
        db.setLastActiveAt(userId, now);
    } catch (_) { /* DB not ready */ }
}

// [2026-11-27] Securitate etapa 2 — inactivitatea si pe rutele de admin. `/auth/` e public in
// createSessionAuth (rutele de admin din auth.js isi verifica singure tokenul, rolul si versiunea),
// deci o sesiune de admin uitata deschisa nu expira niciodata pe ele. Montata in auth.js inaintea
// tuturor rutelor /admin. Token lipsa/invalid → lasa ruta sa raspunda (ea da 401/403).
function createAdminIdleGuard(jwtSecret) {
    return function adminIdleGuard(req, res, next) {
        const token = req.cookies && req.cookies.zeus_token;
        let uid = null;
        let tv = null;
        try { const d = token ? jwt.verify(token, jwtSecret, { algorithms: ['HS256'] }) : null; uid = d ? d.id : null; tv = d ? (d.tokenVersion ?? 0) : null; } catch (_) { uid = null; }
        if (!uid) return next();
        // [2026-11-27] revizie M-2: un token revocat (parola schimbata) nu e o sesiune — nu prelungeste nimic;
        // ruta il respinge singura
        try {
            const fresh = require('../services/database').findUserById(uid);
            if (!fresh || tv !== (fresh.token_version ?? 0)) return next();
        } catch (_) { return next(); }
        const last = _readLastActive(uid);
        const now = Date.now();
        if (last && (now - last) > INACTIVITY_TIMEOUT_MS) {
            _activity.delete(uid);
            _lastPersistedTs.delete(uid);
            res.clearCookie('zeus_token', { path: '/' });
            try { require('../services/database').auditLog(uid, 'INACTIVITY_TIMEOUT', { inactiveMs: now - last, admin: true }, req.ip); } catch (_) {}
            return res.status(401).json({ error: 'Session expired due to inactivity' });
        }
        _writeLastActive(uid, now);
        next();
    };
}

module.exports = { createSessionAuth, createAdminIdleGuard, cookieParser, getActiveSessions, resetActivity };
