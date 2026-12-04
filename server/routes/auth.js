// Zeus Terminal — Authentication Routes
// Uses SQLite via database.js for all user storage
'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
const db = require('../services/database');
const logger = require('../services/logger');
const { getActiveSessions, resetActivity, createAdminIdleGuard } = require('../middleware/sessionAuth');
const accessLevel = require('../services/accessLevel');
const accountEmails = require('../services/accountEmails');
const emailConfirm = require('../services/emailConfirm');
function _mask(email) { if (!email) return '?'; const [u, d] = email.split('@'); return u[0] + '***@' + (d || '?'); }

const router = express.Router();
if (!process.env.JWT_SECRET) {
    console.error('[AUTH] FATAL: JWT_SECRET is not set in .env — server cannot start safely');
    process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET;
// [M8] Default 1d (24h). Inactivity timeout (sessionAuth) handles long-lived sessions safely.
// Env-configurable up to 30d for users who want it.
const JWT_EXPIRY_DAYS = Math.max(1, Math.min(30, parseInt(process.env.JWT_EXPIRY_DAYS, 10) || 1));
const JWT_EXPIRY = JWT_EXPIRY_DAYS + 'd';
const BCRYPT_ROUNDS = 10;

// ─── 2FA Code Store (in-memory, codes expire after 5 min) ───
const pendingCodes = new Map(); // email → { code, role, userId, attempts, expiresAt }
const CODE_TTL = 5 * 60 * 1000; // 5 minutes
const MAX_ATTEMPTS = 5;

// ─── Login Rate Limit (per-IP) — [SEC-1] SQLite-backed, survives pm2 reload ───
const LOGIN_WINDOW = 15 * 60 * 1000; // 15 minutes
const LOGIN_MAX = 10; // max attempts per window

// ─── Verify-Code Rate Limit (per-IP) ───
const verifyAttempts = new Map(); // ip → { count, resetAt }
const VERIFY_WINDOW = 15 * 60 * 1000;
const VERIFY_MAX = 3; // Reduced from 10 — 6-digit code + 3 attempts is sufficient

// ─── PIN Rate Limit (per-user) ───
// [M9] Exponential backoff: after each PIN_MAX failures, the next window doubles
// (15min → 1h → 4h → 24h). Resets on successful PIN unlock or after 24h idle.
const pinAttempts = new Map(); // userId → { count, resetAt, lockoutLevel }
const PIN_WINDOW = 15 * 60 * 1000;
const PIN_MAX = 5;
const PIN_LOCKOUT_LEVELS = [15 * 60 * 1000, 60 * 60 * 1000, 4 * 60 * 60 * 1000, 24 * 60 * 60 * 1000]; // 15m,1h,4h,24h

// ─── Login Rate Limit (per-email) — [SEC-1] SQLite-backed ───
const LOGIN_EMAIL_MAX = 5;

// [AUTH-1] 2FA email-send rate limiter — prevents email bombing via repeated
// /login submits cu correct password (each one would otherwise queue another
// 2FA email). Tracks send count per email în a rolling window. SEPARATE from
// the SEC-1 SQLite per-email login attempts (which counts FAILED logins);
// this counts SUCCESSFUL pendingCodes.set + _sendCode dispatches.
const _2faSendTracker = new Map(); // email → { count, windowStart }
const _2FA_WINDOW_MS = 10 * 60 * 1000; // 10 minutes rolling window
const _2FA_MAX_SENDS = 3; // max 3 codes per email per 10 minutes

// Periodic cleanup of expired codes and stale rate-limit entries (every 5 min)
setInterval(() => {
    const now = Date.now();
    for (const [k, v] of pendingCodes) { if (now > v.expiresAt) pendingCodes.delete(k); }
    for (const [k, v] of verifyAttempts) { if (now > v.resetAt) verifyAttempts.delete(k); }
    for (const [k, v] of pinAttempts) { if (now > v.resetAt) pinAttempts.delete(k); }
    // [SEC-1] Prune expired login-attempt rows from SQLite
    try { db.loginAttemptPruneExpired(now); } catch (_) { }
    // [AUTH-1] Prune expired 2FA send-tracker entries
    for (const [k, v] of _2faSendTracker) { if (now - v.windowStart > _2FA_WINDOW_MS) _2faSendTracker.delete(k); }
}, 5 * 60 * 1000);

// ─── Email Transporter ───
let _mailer = null;
function _getMailer() {
    if (_mailer) return _mailer;
    const host = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT, 10) || 587;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    if (!host || !user || !pass) {
        console.warn('[AUTH] SMTP not configured — 2FA codes will be logged to console');
        return null;
    }
    _mailer = nodemailer.createTransport({
        host, port,
        secure: port === 465,
        auth: { user, pass }
    });
    return _mailer;
}

function _generateCode() {
    return crypto.randomInt(100000, 999999).toString();
}

// Password policy — 12 chars min, uppercase + lowercase + digit
// [2026-11-27] extra 6 — parolele cunoscute ca furate (Have I Been Pwned, k-anonymity). Serviciul cazut → nu blocam.
const PWNED_MSG = 'This password has appeared in a data breach, so attackers try it first. Choose a different one.';
async function _pwnedPassword(pw) {
    try { return (await require('../services/pwnedPasswords').isPwned(pw)) === true; } catch (_) { return false; }
}

function _validatePassword(pw) {
    if (!pw || pw.length < 12) return 'Password must be at least 12 characters';
    if (pw.length > 128) return 'Password cannot exceed 128 characters';
    if (!/[a-z]/.test(pw)) return 'Password must contain at least one lowercase letter';
    if (!/[A-Z]/.test(pw)) return 'Password must contain at least one uppercase letter';
    if (!/\d/.test(pw)) return 'Password must contain at least one digit';
    return null;
}

// `purpose` spune PENTRU CE e codul (login / change_password / change_email /
// forgot_password / close_account). Pana pe 14 nov toate cele cinci primeau un
// singur email, care scria „Login verification code" — inclusiv cel pentru
// inchiderea contului.
async function _sendCode(email, code, purpose) {
    const mailer = _getMailer();
    if (!mailer) {
        // SMTP not configured — log code to console for local dev
        console.warn(`[AUTH-2FA] SMTP not configured — DEV CODE for ${email}: ${code}`);
        return true;
    }
    try {
        let m = accountEmails.codeEmail(purpose || 'login', code, CODE_TTL / 60000);
        // [2026-11-27] cod anti-phishing si in emailurile cu cod
        try { m = accountEmails.withAntiPhishing(m, db.getAntiPhishingByEmail(email)); } catch (_) { /* fara cuvant */ }
        await mailer.sendMail({ from: accountEmails.fromHeader(), to: email, subject: m.subject, text: m.text, html: m.html, headers: accountEmails.mailHeaders() });
        logger.info('AUTH', '2FA code sent', { to: _mask(email) });
        return true;
    } catch (err) {
        logger.error('AUTH', '2FA send failed', { to: _mask(email), error: err.message });
        return false;
    }
}

// ─── Helpers ───

// [SEC-1] Counters live in SQLite (table login_attempts) so a pm2 reload can't
// reset an attacker's window. Kind is 'ip' or 'email'; max is LOGIN_MAX vs LOGIN_EMAIL_MAX.
function _bumpLoginAttempt(kind, key, max) {
    const now = Date.now();
    const row = db.loginAttemptGet(kind, key);
    if (!row || now > row.reset_at) {
        db.loginAttemptUpsert(kind, key, 1, now + LOGIN_WINDOW);
        return true;
    }
    const nextCount = row.count + 1;
    db.loginAttemptUpsert(kind, key, nextCount, row.reset_at);
    return nextCount <= max;
}

function _checkLoginRate(ip) {
    return _bumpLoginAttempt('ip', ip, LOGIN_MAX);
}

function _checkLoginRateEmail(email) {
    return _bumpLoginAttempt('email', email, LOGIN_EMAIL_MAX);
}

function _setAuthCookie(res, token, userId) {
    res.cookie('zeus_token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production', // HTTPS only in prod (Cloudflare handles this)
        sameSite: 'lax',
        maxAge: JWT_EXPIRY_DAYS * 24 * 60 * 60 * 1000, // [SC-02] matches JWT_EXPIRY
        path: '/'
    });
    // [R21] Companion non-httpOnly cookie so client-side can read userId for
    // per-user localStorage scoping. User id is not secret (session token
    // stays httpOnly); this only exposes the id, not auth.
    if (userId != null) {
        res.cookie('zeus_uid', String(userId), {
            httpOnly: false,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: JWT_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
            path: '/'
        });
    }
}


// ─── [2026-11-27] Garzi anti-bot (dupa atacul 13–27 nov) ───
const authGuard = require('../services/authGuard');
const twoFactor = require('../services/twoFactor');
const adminRoles = require('../services/adminRoles');
// [2026-11-27] limita pe CONT pentru codurile din aplicatie la login
const TOTP_LOGIN_MAX = 10;
const TOTP_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const REG_IP_MAX = 3, REG_IP_WINDOW = 10 * 60 * 1000;          // 3 inscrieri / IP / 10 min
const FGPW_USER_MAX = 3, FGPW_USER_WINDOW = 60 * 60 * 1000;    // 3 coduri de resetare / CONT / ora

/** Inscrierile sunt deschise? Comutator in admin (system_settings.registration_open). Implicit DA. */
function _registrationOpen() {
    try { return typeof db.getSystemSetting !== 'function' || db.getSystemSetting('registration_open') !== '0'; }
    catch (_) { return true; }
}

/**
 * Cloudflare Turnstile. Fara TURNSTILE_SECRET in .env nu se cere (comportamentul de pana acum).
 * Cu cheia setata: fara token sau cu serviciul Cloudflare indisponibil → REFUZ (fail-closed).
 */
async function _turnstileOk(req) {
    const secret = process.env.TURNSTILE_SECRET;
    if (!secret) return true;
    const token = (req.body && req.body.turnstileToken) || req.get('cf-turnstile-response');
    if (!token || typeof token !== 'string' || token.length > 2048) return false;
    try {
        const body = new URLSearchParams({ secret, response: token, remoteip: req.ip || '' });
        const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            method: 'POST', body, signal: AbortSignal.timeout(5000),
        });
        const j = await r.json();
        return !!(j && j.success === true);
    } catch (_) { return false; }
}
const _TURNSTILE_FAIL = { error: 'Verification failed. Please refresh the page and try again.' };

// ─── [2026-11-27] GET /auth/turnstile-config — cheia PUBLICA Turnstile pentru pagina (secretul ramane pe server) ───
router.get('/turnstile-config', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const site = process.env.TURNSTILE_SITE_KEY, secret = process.env.TURNSTILE_SECRET;
    res.json({ siteKey: site && secret ? site : null });
});

// ─── POST /auth/register ───
// [b450] acelasi raspuns pentru cont nou, adresa deja existenta sau adresa refuzata (nu se poate afla)
function _registerReply() {
    return emailConfirm.enabled()
        ? { ok: true, pending: true, confirm: true, message: 'Check your email and open the link we sent to confirm it is you. After that your request goes to approval. Look in Spam too. The link works for 24 hours.' }
        : { ok: true, pending: true, message: 'Account created. Waiting for admin approval.' };
}
const _requestDetails = (req) => ({ ip: req.ip, ua: req.get('user-agent'), country: req.get('cf-ipcountry') });
/** Cererea e reala: am primit cererea (catre om) + instiintare (catre admin). */
function _announceRequest(email, details) {
    void accountEmails.sendAccountEmail('registered', email);
    require('../services/adminNotify').newAccountRequest(email, Date.now(), details);
}

router.post('/register', async (req, res) => {
    if (!_checkLoginRate(req.ip)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    if (!_registrationOpen()) return res.status(403).json({ error: 'Registrations are temporarily closed.' });
    if (!(await _turnstileOk(req))) return res.status(403).json(_TURNSTILE_FAIL);
    if (!authGuard.hit(db, 'reg_ip', req.ip, REG_IP_MAX, REG_IP_WINDOW)) {
        return res.status(429).json({ error: 'Too many sign-ups from this network. Try again later.' });
    }
    try {
        const { email, password, termsAcceptedAt, termsVersion } = req.body;
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }

        // [LEGAL-1] Require explicit acceptance of Terms / Privacy / Cookie policies (GDPR Art. 7)
        if (!termsAcceptedAt || typeof termsAcceptedAt !== 'string' || !termsVersion || typeof termsVersion !== 'string') {
            return res.status(400).json({ error: 'You must accept the Terms, Privacy and Cookie policies to register.' });
        }

        const normalEmail = email.toLowerCase().trim();

        // Validate email format
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalEmail)) {
            return res.status(400).json({ error: 'Invalid email format' });
        }

        // [S3B3] Uniform password policy
        var _pwErr = _validatePassword(password);
        if (_pwErr) {
            return res.status(400).json({ error: _pwErr });
        }
        if (await _pwnedPassword(password)) return res.status(400).json({ error: PWNED_MSG });

        // [2026-11-27] Adrese temporare / semnatura botilor (`verify_…`): acelasi raspuns ca la o
        // inscriere reusita (nu-i spunem botului ce a declansat), dar NU se creeaza contul si nu pleaca email.
        if (authGuard.isSuspiciousSignupEmail(normalEmail)) {
            db.auditLog(null, 'REGISTER_BLOCKED_SUSPICIOUS', { domain: normalEmail.split('@')[1] || '' }, req.ip);
            return res.json(_registerReply());
        }

        // Check if user exists — generic response to prevent email enumeration
        const existing = db.findUserByEmail(normalEmail);
        if (existing) {
            // [b450] cont neconfirmat: link nou (parola NU se schimba de pe o cerere neautentificata)
            if (!existing.approved && existing.email_confirmed === 0 && emailConfirm.enabled()) emailConfirm.resend(existing, _requestDetails(req));
            return res.json(_registerReply());
        }

        // Limit max users (security — prevent mass registration)
        const MAX_USERS = parseInt(process.env.MAX_USERS, 10) || 10;
        const currentCount = db.countUsers();
        if (currentCount >= MAX_USERS) {
            return res.status(403).json({ error: 'Maximum number of accounts reached' });
        }

        // First user = admin (auto-approved), rest need approval
        const isFirst = currentCount === 0;
        const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
        const role = isFirst ? 'admin' : 'user';
        const userId = db.createUser(normalEmail, hash, role, isFirst);
        db.addPasswordHistory(userId, hash);

        // [2026-06-25] Referral — attribute the inviter if the signup used a valid ref code.
        try {
            const ref = req.body && req.body.ref;
            if (ref && typeof ref === 'string') {
                const inviter = db.findUserByReferralCode(ref);
                if (inviter && inviter.id !== userId) { db.setReferredBy(userId, inviter.id); db.auditLog(userId, 'REFERRED_SIGNUP', { inviter: inviter.id, ref: String(ref).slice(0, 20) }, req.ip); }
            }
        } catch (_) { /* best-effort, never block registration */ }

        // [LEGAL-1] Persist consent record (GDPR Art. 7 — demonstrability)
        try { db.setUserTermsConsent(userId, termsAcceptedAt, termsVersion); } catch (_) { /* best-effort */ }

        db.auditLog(userId, 'USER_REGISTERED', { role, autoApproved: isFirst, termsVersion, termsAcceptedAt }, req.ip);

        if (isFirst) {
            // Admin auto-login (JWT includes id + tokenVersion for session invalidation)
            const token = jwt.sign({ id: userId, email: normalEmail, role: 'admin', tokenVersion: 1 }, JWT_SECRET, { expiresIn: JWT_EXPIRY });
            _setAuthCookie(res, token, userId);
            resetActivity(userId, Date.now());
            logger.info('AUTH', 'Admin registered', { email: _mask(normalEmail) });
            return res.json({ ok: true, email: normalEmail, role: 'admin' });
        }

        // Non-admin: registered but pending approval
        logger.info('AUTH', 'User registered (pending)', { email: _mask(normalEmail) });
        // [2026-11-13] „Am primit cererea, se aproba manual." Doar pentru un cont
        // NOU creat acum — ramura de mai sus, pentru o adresa care exista deja,
        // nu trimite nimic (altfel oricine ar putea bombarda un cont existent).
        // Neasteptat: raspunsul nu depinde de email.
        // [b450] intai confirmarea adresei; adminul afla abia dupa (fara SMTP: ca inainte)
        if (emailConfirm.enabled()) {
            db.setEmailConfirmed(userId, false);
            emailConfirm.issue(userId, normalEmail, _requestDetails(req));
        } else {
            _announceRequest(normalEmail, _requestDetails(req));
        }
        res.json(_registerReply());
    } catch (err) {
        logger.error('AUTH', 'Register error', { error: err.message });
        res.status(500).json({ error: 'Internal error' });
    }
});

// ─── GET /auth/check-ref — public: validate a referral code + show the inviter's public name ───
// Pre-auth (signup form). Returns ONLY the inviter's public display name — never email or id.
router.get('/check-ref', (req, res) => {
    try {
        const code = req.query.code;
        if (!code || typeof code !== 'string' || code.length > 24) return res.json({ ok: true, valid: false });
        const inviter = db.findUserByReferralCode(code);
        if (!inviter) return res.json({ ok: true, valid: false });
        const p = db.getUserProfileById(inviter.id) || {};
        const name = p.display_name || (p.username ? '@' + p.username : 'a ZEUS trader');
        res.json({ ok: true, valid: true, inviter: name });
    } catch (_) {
        res.json({ ok: true, valid: false });
    }
});

// ─── POST /auth/confirm-email — apasarea butonului de pe confirm-email.html ───
router.post('/confirm-email', (req, res) => {
    if (!authGuard.hit(db, 'confirm_ip', req.ip, 30, 10 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
    }
    try {
        const done = emailConfirm.confirm(req.body && req.body.token);
        if (!done) return res.status(400).json({ error: 'This link is no longer valid. Sign in with your email and password and we will send you a new one.' });
        const user = db.findUserById(done.userId);
        db.auditLog(done.userId, 'EMAIL_CONFIRMED', {}, req.ip);
        if (user && !user.approved) _announceRequest(user.email, done.details);
        res.json({ ok: true, message: 'Email confirmed. Your request is now waiting for approval — we will email you when it is approved.' });
    } catch (err) {
        logger.error('AUTH', 'Confirm email error', { error: err.message });
        res.status(500).json({ error: 'Internal error' });
    }
});

// ─── POST /auth/login — Step 1: verify password, send 2FA code ───
router.post('/login', async (req, res) => {
    try {
        // Rate limit by IP
        if (!_checkLoginRate(req.ip)) {
            return res.status(429).json({ error: 'Too many login attempts. Wait 15 minutes.' });
        }
        if (!(await _turnstileOk(req))) return res.status(403).json(_TURNSTILE_FAIL);

        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }

        const normalEmail = email.toLowerCase().trim();
        const user = db.findUserByEmail(normalEmail);

        if (!user) {
            // [SEC-2] IP-tagged log for fail2ban (unknown email = probing)
            logger.warn('AUTH', 'LOGIN_FAILED unknown_email ip=' + req.ip, { email: _mask(normalEmail), ip: req.ip });
            // [AUTH-2] Constant-time defense: spend ~bcrypt.compare time even
            // on unknown email so timing differential doesn't leak email
            // validity to attackers. Without this, valid email + wrong password
            // takes ~100ms (bcrypt.compare on 12-round hash) while unknown email
            // returns instantly — timing distinguishes valid/invalid emails.
            // Compare against a known-bad hash; result always false (never
            // authenticates). Per-email rate bucket isn't hit on this path
            // (intentional — see SEC-2/AUTH-2 reasoning în bug book).
            try { await bcrypt.compare(password || '', '$2a$12$0000000000000000000000.0000000000000000000000000000000'); } catch (_) {}
            return res.status(401).json({ error: 'Incorrect email or password' });
        }

        // Check account status (blocked?)
        if (user.status === 'blocked') {
            return res.status(403).json({ error: 'Your account has been blocked.' });
        }

        // Check ban
        if (user.status === 'banned' && user.banned_until) {
            const banEnd = new Date(user.banned_until);
            if (banEnd > new Date()) {
                const remaining = banEnd.getFullYear() >= 9999 ? 'permanent' : banEnd.toLocaleString('ro-RO');
                return res.status(403).json({ error: 'Your account is suspended until: ' + remaining });
            }
            // Ban expired — auto-unban
            db.unbanUser(user.id);
        }

        // Per-email rate limit (prevents targeted brute-force on known accounts)
        if (!_checkLoginRateEmail(normalEmail)) {
            return res.status(429).json({ error: 'Too many attempts for this account. Try again in 15 minutes.' });
        }

        const valid = await bcrypt.compare(password, user.password_hash);
        if (!valid) {
            db.auditLog(user.id, 'LOGIN_FAILED', { reason: 'wrong_password' }, req.ip);
            // [SEC-2] IP-tagged log so fail2ban can ban brute-forcers
            logger.warn('AUTH', 'LOGIN_FAILED wrong_password ip=' + req.ip, { email: _mask(normalEmail), ip: req.ip });
            return res.status(401).json({ error: 'Incorrect email or password' });
        }

        // Reject expired temporary password (set by admin reset)
        if (user.pwd_temp_expires_at && new Date(user.pwd_temp_expires_at) < new Date()) {
            db.auditLog(user.id, 'LOGIN_FAILED', { reason: 'temp_password_expired' }, req.ip);
            logger.warn('AUTH', 'LOGIN_FAILED temp_password_expired ip=' + req.ip, { email: _mask(normalEmail), ip: req.ip });
            return res.status(401).json({ error: 'Your temporary password has expired. Ask an administrator for a new one.' });
        }

        // Check approval
        if (!user.approved) {
            if (user.email_confirmed === 0 && emailConfirm.enabled()) {
                emailConfirm.resend(user, _requestDetails(req));
                return res.status(403).json({ error: 'Please confirm your email first. Open the link we sent to your inbox (check Spam too).' });
            }
            return res.status(403).json({ error: 'You already have a pending access request — it is awaiting administrator approval.' });
        }

        // [2026-11-27] Securitate etapa 2 — cont cu 2FA din aplicatie: codul vine din telefon, IN LOCUL
        // emailului (cine are emailul si parola nu mai intra). Orice cod de email cerut inainte e inlocuit.
        if (twoFactor.isEnabled(user.id)) {
            pendingCodes.set(normalEmail, {
                method: 'totp', code: null, role: user.role || 'user', userId: user.id,
                attempts: 0, expiresAt: Date.now() + CODE_TTL,
            });
            logger.info('AUTH', '2FA (authenticator) required for login', { email: _mask(normalEmail) });
            return res.json({ ok: true, needsCode: true, method: 'totp', message: 'Enter the 6-digit code from your authenticator app, or a backup code.' });
        }

        // [AUTH-1] 2FA email-bombing rate limit — gate before pendingCodes.set
        // + _sendCode dispatch. Without this, attacker (or buggy client cu
        // automatic retry) flooding /login cu correct credentials triggers
        // unlimited 2FA emails, abusing SMTP and degrading mailbox UX.
        // Window: 10 min, max 3 sends per email. Returns 429 when exceeded.
        // Uses in-memory Map (not SQLite) — restart resets bucket which is
        // acceptable risk; rate-limit is a soft defense, not auth gate.
        {
            const _now = Date.now();
            const _track = _2faSendTracker.get(normalEmail) || { count: 0, windowStart: _now };
            if (_now - _track.windowStart > _2FA_WINDOW_MS) {
                // Window expired — reset counter
                _track.count = 0;
                _track.windowStart = _now;
            }
            if (_track.count >= _2FA_MAX_SENDS) {
                logger.warn('AUTH', `2FA send rate limit hit uid=${user.id} email=${_mask(normalEmail)} ip=${req.ip} count=${_track.count}/${_2FA_MAX_SENDS}`);
                return res.status(429).json({ error: 'Too many 2FA codes sent — try again in a few minutes.' });
            }
            _track.count++;
            _2faSendTracker.set(normalEmail, _track);
        }

        // Generate and send 2FA code.
        // [AUTH-4] On /login retry within active window, REUSE existing
        // pending code instead of overwriting. Previously: new code orphaned
        // the first one — user mistypes-then-retries got mismatched codes.
        // Now: same code re-emailed (identical to first send), attempts
        // counter preserved, expiry preserved. Fresh code only when no
        // pending entry exists or previous expired.
        const _now = Date.now();
        const _existing = pendingCodes.get(normalEmail);
        // [2026-11-27] revizie M-1: o incercare 2FA (cod null) nu se refoloseste ca un cod de email
        const _hasValidPending = _existing && _existing.method !== 'totp' && !!_existing.code && _existing.expiresAt > _now;
        const code = _hasValidPending ? _existing.code : _generateCode();
        pendingCodes.set(normalEmail, {
            code,
            role: user.role || 'user',
            userId: user.id,
            attempts: _hasValidPending ? _existing.attempts : 0,
            expiresAt: _hasValidPending ? _existing.expiresAt : _now + CODE_TTL,
        });

        // [ZT-AUD-C3] 2FA is mandatory. If SMTP isn't available we never
        // bypass — in production we fail, in dev we surface the code via
        // server console so the operator can still complete the flow without
        // skipping the 2FA challenge entirely.
        const mailer = _getMailer();
        if (!mailer) {
            const isProd = process.env.NODE_ENV === 'production';
            if (isProd) {
                pendingCodes.delete(normalEmail);
                logger.error('AUTH', 'Login blocked — SMTP not configured in production', { email: _mask(normalEmail) });
                db.auditLog(user.id, 'LOGIN_FAILED', { reason: 'no_smtp_no_bypass' }, req.ip);
                return res.status(503).json({ error: 'Email service unavailable. Cannot send 2FA code. Try again later.' });
            }
            // Dev/test: keep the code in pendingCodes and print it server-side.
            console.warn(`[AUTH-2FA][DEV] SMTP not configured. 2FA code for ${_mask(normalEmail)}: ${code}`);
            logger.warn('AUTH', '2FA code printed to console (dev, no SMTP)', { email: _mask(normalEmail) });
            return res.json({ ok: true, needsCode: true, method: 'email', message: '2FA code printed to the server console (dev mode).' });
        }

        const sent = await _sendCode(normalEmail, code, 'login');
        if (!sent) {
            pendingCodes.delete(normalEmail);
            logger.error('AUTH', 'SMTP failed, login blocked', { email: _mask(normalEmail) });
            return res.status(503).json({ error: 'Email service unavailable. Cannot send 2FA code. Try again later.' });
        }

        logger.info('AUTH', '2FA code sent for login', { email: _mask(normalEmail) });
        res.json({ ok: true, needsCode: true, method: 'email', message: 'A verification code was sent to your email.' });
    } catch (err) {
        console.error('[AUTH] Login error:', err.message);
        res.status(500).json({ error: 'Internal error' });
    }
});

// ─── POST /auth/verify-code — Step 2: verify 2FA code, set cookie ───
router.post('/verify-code', (req, res) => {
    try {
        // Per-IP rate limit
        const ip = req.ip;
        const now = Date.now();
        let va = verifyAttempts.get(ip);
        if (!va || now > va.resetAt) { va = { count: 0, resetAt: now + VERIFY_WINDOW }; verifyAttempts.set(ip, va); }
        va.count++;
        if (va.count > VERIFY_MAX) {
            return res.status(429).json({ error: 'Too many verification attempts. Try again later.' });
        }

        const { email, code } = req.body;
        if (!email || !code) {
            return res.status(400).json({ error: 'Email and code are required' });
        }

        const normalEmail = email.toLowerCase().trim();
        const pending = pendingCodes.get(normalEmail);

        if (!pending) {
            return res.status(400).json({ error: 'No active code. Please sign in again.' });
        }

        // Check expiration
        if (Date.now() > pending.expiresAt) {
            pendingCodes.delete(normalEmail);
            return res.status(400).json({ error: 'The code has expired. Please sign in again.' });
        }

        // Check attempts
        pending.attempts++;
        if (pending.attempts > MAX_ATTEMPTS) {
            pendingCodes.delete(normalEmail);
            return res.status(429).json({ error: 'Too many attempts. Please sign in again.' });
        }

        if (pending.method === 'totp') {
            // [2026-11-27] cod din aplicatie sau de rezerva; plus o limita pe CONT (cine are parola nu poate
            // relua login-ul la nesfarsit ca sa ghiceasca: 10 coduri / 15 min, pastrat in SQLite)
            if (!authGuard.hit(db, 'totp_login', pending.userId, TOTP_LOGIN_MAX, TOTP_LOGIN_WINDOW_MS)) {
                pendingCodes.delete(normalEmail);
                db.auditLog(pending.userId, 'LOGIN_2FA_THROTTLED', {}, req.ip);
                return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes and sign in again.' });
            }
            const v = twoFactor.verifyLogin(pending.userId, code);
            if (!v.ok) {
                db.auditLog(pending.userId, 'LOGIN_2FA_FAILED', { attempt: pending.attempts }, req.ip);
                return res.status(401).json({ error: 'Incorrect code. You have ' + (MAX_ATTEMPTS - pending.attempts) + ' attempts left.' });
            }
            if (v.method === 'recovery') db.auditLog(pending.userId, 'LOGIN_RECOVERY_CODE_USED', { left: v.recoveryLeft }, req.ip);
        } else {
            // Verify code (constant-time comparison)
            const codeStr = String(code).trim();
            if (codeStr.length !== 6 || !crypto.timingSafeEqual(Buffer.from(codeStr), Buffer.from(pending.code))) {
                return res.status(401).json({ error: 'Incorrect code. You have ' + (MAX_ATTEMPTS - pending.attempts) + ' attempts left.' });
            }
        }

        // Success — clear code and set JWT (includes user id + tokenVersion)
        pendingCodes.delete(normalEmail);
        const freshUser = db.findUserById(pending.userId);
        const token = jwt.sign({ id: pending.userId, email: normalEmail, role: pending.role, tokenVersion: freshUser ? freshUser.token_version : 1 }, JWT_SECRET, { expiresIn: JWT_EXPIRY });
        _setAuthCookie(res, token, pending.userId);
        // Reset inactivity tracking so this fresh session isn't immediately
        // tripped by the previous session's stale last_active_at.
        resetActivity(pending.userId, Date.now());

        // [2026-11-27] extra 3: intrare de pe un IP nou → email (verificat INAINTE de a scrie intrarea curenta)
        try {
            const ns = require('../services/newSignIn');
            if (ns.shouldNotify(pending.userId, req.ip, Number.MAX_SAFE_INTEGER)) {
                void accountEmails.sendAccountEmail('new_sign_in', normalEmail, { data: { ip: req.ip, at: Date.now(), device: ns.deviceOf(req.get('user-agent')) } });
            }
        } catch (_) { /* emailul nu opreste intrarea */ }
        db.auditLog(pending.userId, 'LOGIN_SUCCESS', { device: require('../services/newSignIn').deviceOf(req.get('user-agent')) }, req.ip);
        logger.info('AUTH', 'Login verified', { email: _mask(normalEmail), role: pending.role });
        res.json({ ok: true, email: normalEmail, role: pending.role });
    } catch (err) {
        console.error('[AUTH] Verify-code error:', err.message);
        res.status(500).json({ error: 'Internal error' });
    }
});

// ─── [2026-11-28] Intrare cu PASSKEY (amprenta / fata / PIN-ul dispozitivului) ───
// Passkey-ul cere verificarea utilizatorului si e legat de domeniu → tine loc de parola SI de al doilea
// factor (inclusiv 2FA din aplicatie). Contul trece prin ACELEASI verificari ca la parola: blocat,
// suspendat, neaprobat. Stins pana la PASSKEY_ENABLED=true.
const PASSKEY_IP_MAX = 20, PASSKEY_IP_WINDOW = 15 * 60 * 1000;
const PASSKEY_OPT_MAX = 60;   // cererile de provocare: ieftine, dar nu nelimitate
const _passkeys = () => require('../services/passkeys').live();
/** [2026-11-28] revizie: cine isi reseteaza parola (sau o reseteaza adminul) pierde si passkey-urile — un passkey
 *  lasat de un hot nu supravietuieste resetarii. Schimbarea parolei din Settings (cu parola veche) nu le atinge. */
function _clearPasskeys(uid, reason, ip) {
    try {
        const n = db.passkeyDeleteAll ? db.passkeyDeleteAll(uid) : 0;
        if (n) db.auditLog(uid, 'PASSKEYS_CLEARED', { reason, count: n }, ip);
    } catch (_) { /* resetarea nu se opreste din cauza asta */ }
}
function _passkeyFailsOver(ip) {
    const row = db.loginAttemptGet && db.loginAttemptGet('passkey_fail', String(ip));
    return !!(row && Date.now() <= row.reset_at && row.count >= PASSKEY_IP_MAX);
}

router.get('/passkey/config', (req, res) => {
    res.json({ ok: true, enabled: _passkeys().config().enabled });
});

router.post('/passkey/options', async (req, res) => {
    try {
        if (!_passkeys().config().enabled) return res.status(404).json({ error: 'Passkeys are not available.' });
        if (_passkeyFailsOver(req.ip) || !authGuard.hit(db, 'passkey_opt', req.ip, PASSKEY_OPT_MAX, PASSKEY_IP_WINDOW)) {
            return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
        }
        const r = await _passkeys().authenticationOptions();
        if (!r.ok) return res.status(503).json({ error: 'Busy — try again in a minute.' });
        res.json({ ok: true, challengeId: r.challengeId, options: r.options });
    } catch (err) {
        logger.warn('AUTH', 'passkey options failed: ' + err.message);
        res.status(500).json({ error: 'Internal error' });
    }
});

router.post('/passkey/verify', async (req, res) => {
    try {
        if (!_passkeys().config().enabled) return res.status(404).json({ error: 'Passkeys are not available.' });
        if (_passkeyFailsOver(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
        const b = req.body || {};
        const r = await _passkeys().authenticationVerify(b.challengeId, b.response);
        if (!r.ok) {
            authGuard.hit(db, 'passkey_fail', req.ip, PASSKEY_IP_MAX, PASSKEY_IP_WINDOW);   // doar esecurile se numara
            if (r.userId) db.auditLog(r.userId, 'LOGIN_PASSKEY_FAILED', { reason: r.error }, req.ip);
            // fail2ban (filtrul prinde „LOGIN_FAILED … ip=") doar pe semnaturi gresite / cheie clonata; un passkey
            // sters ramas in managerul de parole (unknown) sau o fereastra lasata deschisa (expired) NU banuiesc IP-ul
            if (r.error === 'invalid' || r.error === 'counter') logger.warn('AUTH', 'LOGIN_FAILED passkey_' + r.error + ' ip=' + req.ip);
            else logger.info('AUTH', 'passkey sign-in not completed: ' + r.error);
            const msg = r.error === 'expired' ? 'Took too long — try again.'
                : r.error === 'unknown' ? 'This passkey is not registered with Zeus. Sign in with your password, then add it in Settings › Security.'
                    : 'Passkey sign-in failed — try again.';
            return res.status(401).json({ error: msg });
        }
        const user = db.findUserById(r.userId);
        if (!user) return res.status(401).json({ error: 'Passkey sign-in failed — try again.' });
        if (user.status === 'blocked') return res.status(403).json({ error: 'Your account has been blocked.' });
        if (user.status === 'banned' && user.banned_until) {
            const banEnd = new Date(user.banned_until);
            if (banEnd > new Date()) {
                const remaining = banEnd.getFullYear() >= 9999 ? 'permanent' : banEnd.toLocaleString('ro-RO');
                return res.status(403).json({ error: 'Your account is suspended until: ' + remaining });
            }
            db.unbanUser(user.id);
        }
        if (!user.approved) {
            return res.status(403).json({ error: 'You already have a pending access request — it is awaiting administrator approval.' });
        }
        const fresh = db.findUserById(user.id);
        if (!fresh || fresh.status !== 'active') return res.status(403).json({ error: 'Your account is not active.' });
        const role = fresh.role || 'user';
        const token = jwt.sign({ id: fresh.id, email: fresh.email, role, tokenVersion: fresh.token_version }, JWT_SECRET, { expiresIn: JWT_EXPIRY });
        _setAuthCookie(res, token, fresh.id);
        resetActivity(fresh.id, Date.now());
        const ns = require('../services/newSignIn');
        try {
            if (ns.shouldNotify(fresh.id, req.ip, Number.MAX_SAFE_INTEGER)) {
                void accountEmails.sendAccountEmail('new_sign_in', fresh.email, { data: { ip: req.ip, at: Date.now(), device: ns.deviceOf(req.get('user-agent')) } });
            }
        } catch (_) { /* emailul nu opreste intrarea */ }
        db.auditLog(fresh.id, 'LOGIN_SUCCESS', { method: 'passkey', device: ns.deviceOf(req.get('user-agent')) }, req.ip);
        logger.info('AUTH', 'Login verified (passkey)', { email: _mask(fresh.email), role });
        res.json({ ok: true, email: fresh.email, role });
    } catch (err) {
        console.error('[AUTH] Passkey verify error:', err.message);
        res.status(500).json({ error: 'Internal error' });
    }
});

// ─── POST /auth/logout ───
router.post('/logout', (req, res) => {
    res.clearCookie('zeus_token', { path: '/' });
    res.clearCookie('zeus_uid', { path: '/' });
    res.json({ ok: true });
});

// ─── GET /auth/me — check if logged in ───
// [2026-11-27] Gasit pe drum: rutele de cont de mai jos verificau doar semnatura tokenului, nu si versiunea
// lui / starea contului → un token REVOCAT (parola schimbata, „Sign out everywhere else", force-logout) sau
// al unui cont blocat inca mergea pe ele. O singura garda, inaintea lor. Fara token / token invalid → ruta decide.
router.use(['/me', '/pin', '/change-password', '/change-email', '/close-account'], (req, res, next) => {
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return next();
    let d;
    try { d = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }); } catch (_) { return next(); }
    let u = null;
    try { u = d.id ? db.findUserById(d.id) : db.findUserByEmail(d.email); } catch (_) { u = null; }
    if (!u || u.status !== 'active' || (d.tokenVersion ?? 0) !== (u.token_version ?? 0)) {
        res.clearCookie('zeus_token', { path: '/' });
        res.clearCookie('zeus_uid', { path: '/' });
        return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    next();
});

router.get('/me', (req, res) => {
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'Not authenticated' });

    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });

        // If JWT has id, use it; otherwise resolve from DB (legacy token)
        let userId = decoded.id;
        if (!userId) {
            const u = db.findUserByEmail(decoded.email);
            userId = u ? u.id : null;
        }

        // [R21] Refresh companion zeus_uid cookie on every /auth/me. This
        // covers sessions that predate the R21 deploy (they have zeus_token
        // but no zeus_uid) — /auth/me is the first server call on every
        // boot, so uid is restored before any localStorage work.
        if (userId != null) {
            res.cookie('zeus_uid', String(userId), {
                httpOnly: false,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                maxAge: JWT_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
                path: '/'
            });
        }

        // [BETA-GATE] Aplicatia isi pune lacatele dupa nivelul asta. Poarta
        // adevarata e pe server (middleware/viewerGate.js), nu aici.
        // [2026-11-27] rolul din BAZA (tokenul tine rolul de la login, zile intregi) + rolul de staff si
        // permisiunile — clientul doar ascunde ce nu e permis; serverul decide la fiecare actiune
        const _fresh = userId != null ? db.findUserById(userId) : null;
        res.json({ ok: true, id: userId, email: decoded.email, role: (_fresh && _fresh.role) || 'user',
            staffRole: adminRoles.staffRoleOf(_fresh), permissions: adminRoles.permissionsOf(_fresh),
            // [b448] doar DA/NU: adresa panoului nu se mai trimite catre aplicatie
            adminPanelHere: require('../middleware/adminHostGate').isAdminPanelHost(req, process.env),
            accessLevel: accessLevel.levelOf(userId) });
    } catch (err) {
        res.clearCookie('zeus_token', { path: '/' });
        res.clearCookie('zeus_uid', { path: '/' });
        res.status(401).json({ error: 'Token invalid' });
    }
});

// [2026-11-27] inactivitatea se aplica si rutelor de admin (vezi sessionAuth.createAdminIdleGuard)
router.use('/admin', createAdminIdleGuard(JWT_SECRET));

// ─── ADMIN: GET /auth/admin/users — list all users + exchange info ───
router.get('/admin/users', (req, res) => {
    const _g = _adminGuard(req, res, 'users.view'); if (!_g) return;
    try {
        const { caller, decoded } = _g; void decoded;

        const users = db.listUsers().map(u => ({
            id: u.id,
            email: u.email,
            role: u.role || 'user',
            staffRole: adminRoles.staffRoleOf(u),   // [2026-11-27] roluri reale
            approved: !!u.approved,
            emailConfirmed: u.email_confirmed !== 0,   // [b450]
            accessLevel: accessLevel.levelOfUser(u),
            status: u.status || 'active',
            bannedUntil: u.banned_until || null,
            createdAt: u.created_at,
            // [2026-06-26] Installed native APK version (null until the app reports it on boot).
            appVersion: u.app_version_code ? {
                code: u.app_version_code,
                name: u.app_version_name || null,
                platform: u.app_platform || null,
                at: u.app_version_at || null
            } : null
        }));

        // Enrich with exchange connection info
        let exchangeMap = {};
        try {
            const exchanges = db.listAllExchangeAccounts();
            exchanges.forEach(ex => { exchangeMap[ex.email] = ex; });
        } catch (_) { }

        const enriched = users.map(u => {
            const ex = exchangeMap[u.email];
            return {
                ...u,
                exchange: ex ? {
                    connected: true,
                    exchange: ex.exchange,
                    mode: ex.mode,
                    status: ex.status,
                    lastVerified: ex.last_verified_at
                } : { connected: false }
            };
        });

        res.json({ ok: true, users: enriched });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

// ─── ADMIN: GET /auth/admin/pending-count — header badge counter ───
// [2026-06-06] Cheap poll target for the admin shield icon in the main header:
// shows how many registrations await approval without opening the panel.
// Same guard as /admin/users.
router.get('/admin/pending-count', (req, res) => {
    const _g = _adminGuard(req, res, 'users.view'); if (!_g) return;
    try {
        const { caller, decoded } = _g; void decoded;
        // [b450] cererile cu adresa neconfirmata nu se numara
        const count = db.listUsers().filter(u => !u.approved && u.email_confirmed !== 0 && (u.role || 'user') !== 'admin').length;
        res.json({ ok: true, count });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

// ─── ADMIN: POST /auth/admin/approve — approve a user ───
router.post('/admin/approve', (req, res) => {
    const _g = _adminGuard(req, res, 'users.edit'); if (!_g) return;
    try {
        const { caller, decoded } = _g; void decoded;

        const { email } = req.body;
        if (!email) return res.status(400).json({ error: 'Email required' });

        const normalEmail = email.toLowerCase().trim();
        const user = db.findUserByEmail(normalEmail);
        if (!user) return res.status(404).json({ error: 'User not found' });

        // Starea de DINAINTE, citita inainte de scriere: emailul pleaca doar la
        // trecerea din neaprobat in aprobat.
        const wasApproved = !!user.approved;
        db.approveUser(normalEmail);
        db.auditLog(caller.id, 'ADMIN_APPROVE_USER', { targetEmail: normalEmail }, req.ip);
        // [2026-11-13] „Accesul a fost aprobat" — o singura data; o a doua
        // apasare pe Approve nu mai trimite.
        if (!wasApproved) void accountEmails.sendAccountEmail('approved', normalEmail);
        // [b473] si in plic
        if (!wasApproved) { try { require('../services/inbox').post({ userId: user.id, kind: 'account', title: 'Your account was approved', body: 'Welcome to Zeus. Your account is active. New accounts start with view access; full access, including trading with your own exchange keys, is enabled by the team.', createdBy: caller.id }); } catch (_) { /* */ } }
        logger.info('AUTH', 'Admin approved user', { target: _mask(normalEmail) });
        res.json({ ok: true });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

// ─── ADMIN: POST /auth/admin/delete — delete a user ───
// [BETA-GATE 2026-11-13] Ridica sau coboara un cont intre 'viewer' si 'full'.
router.post('/admin/access-level', (req, res) => {
    const _g = _adminGuard(req, res, 'users.edit'); if (!_g) return;
    try {
        const { caller, decoded } = _g; void decoded;
        const { email, level } = req.body || {};
        if (!email) return res.status(400).json({ error: 'Email required' });
        if (level !== 'viewer' && level !== 'full') return res.status(400).json({ error: 'Level must be viewer or full' });
        const target = db.findUserByEmail(String(email).toLowerCase().trim());
        if (!target) return res.status(404).json({ error: 'User not found' });
        if (target.role === 'admin') return res.status(400).json({ error: 'Admin access cannot be changed' });
        const from = accessLevel.levelOfUser(target);
        db.setAccessLevel(target.id, level);
        db.auditLog(caller.id, 'ADMIN_ACCESS_LEVEL', { targetId: target.id, from, to: level }, req.ip);
        // [2026-11-14] Doar la ridicare, si doar daca s-a schimbat ceva.
        if (level === 'full' && from !== 'full') void accountEmails.sendAccountEmail('access_full', target.email);
        // [b473] si in plic
        if (level !== from) { try { require('../services/inbox').post({ userId: target.id, kind: 'account', title: level === 'full' ? 'Full access enabled' : 'Access changed to view only', body: level === 'full' ? 'You can now use every tool, including autotrade and your own exchange keys. Real-money trading asks you to accept the risk first (Terms, section 2.5).' : 'Your account can view markets and tools; trading is turned off.', link: 'settings', createdBy: caller.id }); } catch (_) { /* */ } }
        logger.info('AUTH', 'Admin changed access level', { target: _mask(target.email), from, to: level });
        res.json({ ok: true, accessLevel: level });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

router.post('/admin/delete', (req, res) => {
    const _g = _adminGuard(req, res, 'users.delete'); if (!_g) return;
    try {
        const { caller, decoded } = _g; void decoded;

        const { email } = req.body;
        if (!email) return res.status(400).json({ error: 'Email required' });

        const normalEmail = email.toLowerCase().trim();
        // Can't delete yourself
        if (normalEmail === decoded.email) {
            return res.status(400).json({ error: 'You cannot delete your own account' });
        }

        const target = db.findUserByEmail(normalEmail);
        if (!target) return res.status(404).json({ error: 'User not found' });
        // [2026-11-27] un admin nu se sterge — si NU i se deconecteaza cheile de exchange inainte de refuz
        // (pana azi: deconecta cheile, apoi deleteUser refuza in tacere si raspundea ok:true)
        if (target.role === 'admin') return res.status(400).json({ error: 'Cannot delete an admin account' });

        // Also disconnect their exchange before deleting (cascade should handle it, but be safe)
        db.disconnectExchange(target.id);
        db.deleteUser(normalEmail, 'admin');
        db.auditLog(caller.id, 'ADMIN_DELETE_USER', { targetEmail: normalEmail }, req.ip);
        logger.info('AUTH', 'Admin deleted user', { target: _mask(normalEmail) });
        res.json({ ok: true });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

// ─── ADMIN: POST /auth/admin/reject — reject a pending user (delete) ───
router.post('/admin/reject', (req, res) => {
    const _g = _adminGuard(req, res, 'users.delete'); if (!_g) return;
    try {
        const { caller, decoded } = _g; void decoded;
        const { email } = req.body;
        if (!email) return res.status(400).json({ error: 'Email required' });
        const normalEmail = email.toLowerCase().trim();
        const target = db.findUserByEmail(normalEmail);
        if (!target) return res.status(404).json({ error: 'User not found' });
        if (target.role === 'admin') return res.status(400).json({ error: 'Cannot reject admin' });
        db.rejectUser(normalEmail);
        db.auditLog(caller.id, 'ADMIN_REJECT_USER', { targetEmail: normalEmail }, req.ip);
        logger.info('AUTH', 'Admin rejected user', { target: _mask(normalEmail) });
        res.json({ ok: true });
    } catch (err) { res.status(401).json({ error: 'Token invalid' }); }
});

// ─── ADMIN: POST /auth/admin/block — block/unblock a user ───
router.post('/admin/block', (req, res) => {
    const _g = _adminGuard(req, res, 'users.block'); if (!_g) return;
    try {
        const { caller, decoded } = _g; void decoded;
        const { email, block } = req.body; // block: true/false
        if (!email) return res.status(400).json({ error: 'Email required' });
        const normalEmail = email.toLowerCase().trim();
        const target = db.findUserByEmail(normalEmail);
        if (!target) return res.status(404).json({ error: 'User not found' });
        if (target.role === 'admin') return res.status(400).json({ error: 'Cannot block admin' });
        const newStatus = block ? 'blocked' : 'active';
        // Starea de DINAINTE, citita inainte de scriere: emailul pleaca doar la
        // o schimbare reala, nu la a doua apasare pe acelasi buton.
        const wasBlocked = target.status === 'blocked';
        const wasBanned = !!(target.banned_until && new Date(target.banned_until) > new Date());
        db.setUserStatus(target.id, newStatus);
        if (!block) db.unbanUser(target.id); // unblock also clears ban
        if (block && !wasBlocked) void accountEmails.sendAccountEmail('suspended', target.email);
        if (!block && (wasBlocked || wasBanned)) void accountEmails.sendAccountEmail('restored', target.email);
        db.auditLog(caller.id, block ? 'ADMIN_BLOCK_USER' : 'ADMIN_UNBLOCK_USER', { targetEmail: normalEmail }, req.ip);
        logger.info('AUTH', block ? 'Admin blocked user' : 'Admin unblocked user', { target: _mask(normalEmail) });
        res.json({ ok: true, status: newStatus });
    } catch (err) { res.status(401).json({ error: 'Token invalid' }); }
});

// ─── ADMIN: POST /auth/admin/ban — ban a user for a duration ───
router.post('/admin/ban', (req, res) => {
    const _g = _adminGuard(req, res, 'users.ban'); if (!_g) return;
    try {
        const { caller, decoded } = _g; void decoded;
        const { email, duration } = req.body; // duration: '1h','24h','7d','30d','permanent'
        if (!email || !duration) return res.status(400).json({ error: 'Email and duration required' });
        const normalEmail = email.toLowerCase().trim();
        const target = db.findUserByEmail(normalEmail);
        if (!target) return res.status(404).json({ error: 'User not found' });
        if (target.role === 'admin') return res.status(400).json({ error: 'Cannot ban admin' });
        let bannedUntil = null;
        if (duration === 'permanent') {
            bannedUntil = '9999-12-31T23:59:59Z';
        } else {
            const ms = { '1h': 3600000, '24h': 86400000, '7d': 604800000, '30d': 2592000000 };
            const dur = ms[duration];
            if (!dur) return res.status(400).json({ error: 'Invalid duration. Use: 1h, 24h, 7d, 30d, permanent' });
            bannedUntil = new Date(Date.now() + dur).toISOString();
        }
        db.banUser(target.id, bannedUntil);
        db.auditLog(caller.id, 'ADMIN_BAN_USER', { targetEmail: normalEmail, duration, bannedUntil }, req.ip);
        // Un ban permanent nu are o data de scris.
        void accountEmails.sendAccountEmail('suspended', target.email, { data: duration === 'permanent' ? {} : { until: bannedUntil } });
        logger.info('AUTH', 'Admin banned user', { target: _mask(normalEmail), duration, bannedUntil });
        res.json({ ok: true, bannedUntil });
    } catch (err) { res.status(401).json({ error: 'Token invalid' }); }
});

// ─── ADMIN: GET /auth/admin/audit — paginated audit log ───
router.get('/admin/audit', (req, res) => {
    const _g = _adminGuard(req, res, 'audit.view'); if (!_g) return;
    try {
        const { caller, decoded } = _g; void decoded;

        // [M10] True pagination — limit + offset, with total count
        const limit = parseInt(req.query.limit, 10) || 50;
        const offset = parseInt(req.query.offset, 10) || 0;
        const page = db.listAuditLog(limit, offset);
        res.json({ ok: true, entries: page.rows, total: page.total, limit: page.limit, offset: page.offset });
    } catch (err) { res.status(401).json({ error: 'Token invalid' }); }
});

// ─── Admin auth helper (reusable) ───
// [2026-11-27] Securitate etapa 2 — UNA singura garda pentru toate rutele /auth/admin/*.
// `perm` = permisiunea ceruta (services/adminRoles.js). Super Admin (role 'admin') trece mereu;
// staff (staff_role) trece doar daca are permisiunea SI 2FA pornit; perm null = doar Super Admin.
function _adminGuard(req, res, perm = null) {
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) { res.status(401).json({ error: 'Not authenticated' }); return null; }
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const caller = db.findUserByEmail(decoded.email);
        if (!caller || caller.status !== 'active' || !adminRoles.can(caller, perm)) { res.status(403).json({ error: 'Admin only' }); return null; }
        if ((decoded.tokenVersion ?? 0) !== (caller.token_version ?? 0)) { res.status(401).json({ error: 'Session expired' }); return null; }
        if (!adminRoles.isSuper(caller) && !twoFactor.isEnabled(caller.id)) {
            res.status(403).json({ error: 'Turn on two-factor authentication (Settings › Security) to use the admin panel.' }); return null;
        }
        // staff nu actioneaza asupra Super Adminului sau a altui membru staff (toate rutele iau tinta din body.email)
        if (!adminRoles.isSuper(caller) && req.body && typeof req.body.email === 'string') {
            const t = db.findUserByEmail(req.body.email.toLowerCase().trim());
            if (t && t.id !== caller.id && adminRoles.isStaff(t)) {
                res.status(403).json({ error: 'Staff cannot act on admin or staff accounts.' }); return null;
            }
        }
        return { caller, decoded };
    } catch (_) { res.status(401).json({ error: 'Token invalid' }); return null; }
}

// ─── [2026-11-27] ADMIN: scoate 2FA de pe un cont (telefon + coduri de rezerva pierdute) — revizie I-1 ───
// Niciodata pe propriul cont: o sesiune de admin furata nu are voie sa scoata 2FA-ul adminului.
// Pentru adminul unic, recuperarea e in Book (SQL pe server, cu acces SSH).
router.post('/admin/reset-2fa', (req, res) => {
    const guard = _adminGuard(req, res); if (!guard) return;
    const b = req.body || {};
    if (b.confirm !== 'RESET 2FA') return res.status(400).json({ ok: false, error: 'Type RESET 2FA to confirm' });
    const email = String(b.email || '').toLowerCase().trim();
    const target = email ? db.findUserByEmail(email) : null;
    if (!target) return res.status(404).json({ ok: false, error: 'User not found' });
    if (target.id === guard.caller.id) return res.status(400).json({ ok: false, error: 'You cannot reset two-factor authentication on your own account.' });
    if (!twoFactor.adminReset(target.id)) return res.status(404).json({ ok: false, error: 'Two-factor authentication is not on for this account.' });
    db.auditLog(guard.caller.id, 'ADMIN_RESET_2FA', { targetId: target.id, targetEmail: _mask(email) }, req.ip);
    void accountEmails.sendAccountEmail('two_factor_disabled', target.email);
    logger.info('AUTH', `Admin reset 2FA uid=${target.id}`);
    res.json({ ok: true });
});

// ─── [2026-11-27] extra 2: sesiunile contului — ultimele intrari + „deconecteaza toate celelalte" ───
// Sesiunile sunt tokenuri (nu se tin pe server), deci „celelalte" = toate tokenurile vechi: versiunea creste,
// iar sesiunea curenta primeste imediat un token nou. Un token deja revocat nu poate face nimic aici.
function _sessionUser(req, res) {
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) { res.status(401).json({ ok: false, error: 'Not authenticated' }); return null; }
    try {
        const d = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const u = d.id ? db.findUserById(d.id) : db.findUserByEmail(d.email);
        if (!u || u.status !== 'active' || (d.tokenVersion ?? 0) !== (u.token_version ?? 0)) { res.status(401).json({ ok: false, error: 'Session expired' }); return null; }
        return u;
    } catch (_) { res.status(401).json({ ok: false, error: 'Not authenticated' }); return null; }
}
router.get('/security/recent-signins', (req, res) => {
    const u = _sessionUser(req, res); if (!u) return;
    const rows = (db.recentSignIns(u.id, 10) || []).map((r) => {
        let device = null; try { device = JSON.parse(r.details || '{}').device || null; } catch (_) { device = null; }
        return { ip: r.ip || null, at: r.created_at, device };
    });
    res.json({ ok: true, signins: rows });
});
router.post('/security/logout-others', (req, res) => {
    const u = _sessionUser(req, res); if (!u) return;
    db.bumpTokenVersion(u.id);
    const fresh = db.findUserById(u.id);
    const token = jwt.sign({ id: u.id, email: u.email, role: fresh.role || 'user', tokenVersion: fresh.token_version }, JWT_SECRET, { expiresIn: JWT_EXPIRY });
    _setAuthCookie(res, token, u.id);
    resetActivity(u.id, Date.now());
    db.auditLog(u.id, 'SESSIONS_REVOKED', {}, req.ip);
    res.json({ ok: true });
});

// ─── [2026-11-27] extra 4: cod anti-phishing (apare in fiecare email Zeus catre cont) ───
router.get('/security/anti-phishing', (req, res) => {
    const u = _sessionUser(req, res); if (!u) return;
    res.json({ ok: true, code: u.anti_phishing || null });
});
router.post('/security/anti-phishing', (req, res) => {
    const u = _sessionUser(req, res); if (!u) return;
    const w = accountEmails.cleanAntiPhishing(req.body && req.body.code);
    if (w === undefined) return res.status(400).json({ ok: false, error: 'Use 3 to 20 letters, digits, spaces or dashes.' });
    db.setAntiPhishing(u.id, w);
    db.auditLog(u.id, w ? 'ANTI_PHISHING_SET' : 'ANTI_PHISHING_CLEARED', {}, req.ip);
    res.json({ ok: true, code: w });
});

// ─── [2026-11-27] ADMIN: rol de staff (admin / support / analyst / null) — DOAR Super Admin ───
// Niciodata pe propriul cont si niciodata pe un Super Admin; rolul se citeste din baza la fiecare cerere.
router.post('/admin/staff-role', (req, res) => {
    const guard = _adminGuard(req, res); if (!guard) return;
    const b = req.body || {};
    const role = b.staffRole === null ? null : String(b.staffRole || '');
    if (role !== null && !adminRoles.STAFF_ROLES.includes(role)) return res.status(400).json({ ok: false, error: 'Unknown role' });
    const email = String(b.email || '').toLowerCase().trim();
    const target = email ? db.findUserByEmail(email) : null;
    if (!target) return res.status(404).json({ ok: false, error: 'User not found' });
    if (target.id === guard.caller.id || target.role === 'admin') return res.status(400).json({ ok: false, error: 'Super Admin accounts have every permission already.' });
    db.setStaffRole(target.id, role);
    db.auditLog(guard.caller.id, 'ADMIN_STAFF_ROLE', { targetId: target.id, staffRole: role }, req.ip);
    logger.info('AUTH', `Staff role uid=${target.id} → ${role || 'none'}`);
    res.json({ ok: true, staffRole: role });
});

// ─── [2026-11-27] ADMIN: raportul de securitate (ultimele 24 h din audit_log + alertele Sentinel de azi) ───
router.get('/admin/security-report', (req, res) => {
    const guard = _adminGuard(req, res, 'monitoring.view'); if (!guard) return;
    try {
        const sentinel = require('../services/securitySentinel');
        res.json({ ok: true, report: sentinel.dailyReport(db.db), sentinel: sentinel.summary() });
    } catch (err) {
        logger.warn('AUTH', `security-report failed: ${err.message}`);
        res.status(500).json({ ok: false, error: 'Report unavailable' });
    }
});

// ─── [2026-11-27] ADMIN: inscrierile on/off (in locul unui link cu parola in adresa) ───
router.get('/admin/registration', (req, res) => {
    const guard = _adminGuard(req, res); if (!guard) return;
    res.json({ ok: true, open: _registrationOpen() });
});
router.post('/admin/registration', (req, res) => {
    const guard = _adminGuard(req, res); if (!guard) return;
    if (typeof (req.body && req.body.open) !== 'boolean') return res.status(400).json({ error: 'open (true/false) required' });
    db.setSystemSetting('registration_open', req.body.open ? '1' : '0');
    db.auditLog(guard.caller.id, 'ADMIN_REGISTRATION_TOGGLE', { open: req.body.open }, req.ip);
    res.json({ ok: true, open: req.body.open });
});

// ─── [2026-11-27] ADMIN: sterge TOATE conturile blocate, odata (botii), cu confirmare scrisa ───
router.post('/admin/delete-blocked', (req, res) => {
    const guard = _adminGuard(req, res); if (!guard) return;
    if (!req.body || req.body.confirm !== 'DELETE BLOCKED') return res.status(400).json({ error: 'Type DELETE BLOCKED to confirm' });
    const targets = db.listUsers().filter((u) => u.status === 'blocked' && u.role !== 'admin' && u.id !== guard.caller.id);
    let deleted = 0; const errors = [];
    for (const u of targets) {
        try { db.disconnectExchange(u.id); db.deleteUser(u.email, 'admin'); deleted++; }
        catch (err) { errors.push({ id: u.id, error: err.message }); }
    }
    db.auditLog(guard.caller.id, 'ADMIN_DELETE_BLOCKED', { deleted, ids: targets.map((u) => u.id), errors: errors.length }, req.ip);
    logger.info('AUTH', 'Admin deleted all blocked accounts', { deleted });
    res.json({ ok: true, deleted, errors });
});

// ─── ADMIN: GET /auth/admin/health — server health snapshot ───
router.get('/admin/health', (req, res) => {
    const guard = _adminGuard(req, res, 'monitoring.view'); if (!guard) return;
    let dbStatus = 'ok';
    try { db.db.prepare('SELECT 1').get(); } catch (_) { dbStatus = 'down'; }
    // [PANEL-LABELS 2026-06-12] Read the REAL WS server (global.__zeusWss, set at
    // server.js:1694). The old probe read global.__zeusWSClients which is never
    // assigned anywhere → always undefined → forced WARN (yellow) even though the
    // WebSocket server is up and serving. Report 'ok' when the WSS exists.
    const wss = global.__zeusWss;
    const wsStatus = (wss && wss.clients) ? 'ok' : 'down';
    const health = {
        server: 'ok',
        websocket: wsStatus,
        database: dbStatus,
        exchange: 'ok',
        sync: 'ok',
        audit: 'ok',
        uptime: process.uptime(),
        memory: { rss: process.memoryUsage().rss, heapUsed: process.memoryUsage().heapUsed, heapTotal: process.memoryUsage().heapTotal },
        checkedAt: new Date().toISOString(),
    };
    res.json({ ok: true, health });
});

// NOTE: the "Book of All" endpoint moved to GET /api/admin/book (server/routes/
// admin.js). It must NOT live under /auth/ — that location carries the nginx
// login brute-force rate-limit (zone=zeus_auth 10r/m burst 5) which returned 503
// on the book fetch when the admin panel fired several /auth/admin/* calls.

// ─── ADMIN: GET /auth/admin/users/:id — user detail ───
router.get('/admin/users/:id', (req, res) => {
    const guard = _adminGuard(req, res, 'users.view'); if (!guard) return;
    const id = parseInt(req.params.id, 10);
    if (!id || Number.isNaN(id)) return res.status(400).json({ error: 'Invalid id' });
    const u = db.findUserById(id);
    if (!u) return res.status(404).json({ error: 'User not found' });
    let exchange = { connected: false };
    try {
        const all = db.listAllExchangeAccounts();
        const ex = all.find(x => x.email === u.email);
        if (ex) exchange = { connected: true, exchange: ex.exchange, mode: ex.mode, status: ex.status, lastVerified: ex.last_verified_at };
    } catch (_) {}
    res.json({
        ok: true,
        user: {
            id: u.id,
            email: u.email,
            role: u.role || 'user',
            staffRole: adminRoles.staffRoleOf(u),   // [2026-11-27] roluri reale
            approved: !!u.approved,
            emailConfirmed: u.email_confirmed !== 0,   // [b450]
            accessLevel: accessLevel.levelOfUser(u),
            status: u.status || 'active',
            bannedUntil: u.banned_until || null,
            createdAt: u.created_at,
            updatedAt: u.updated_at,
            tokenVersion: u.token_version,
            exchange,
        },
    });
});

// ─── ADMIN: GET /auth/admin/users/:id/audit — audit filtered by user ───
router.get('/admin/users/:id/audit', (req, res) => {
    const guard = _adminGuard(req, res, 'audit.view'); if (!guard) return;
    const id = parseInt(req.params.id, 10);
    if (!id || Number.isNaN(id)) return res.status(400).json({ error: 'Invalid id' });
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    const u = db.findUserById(id);
    if (!u) return res.status(404).json({ error: 'User not found' });
    // Include both actions performed by user AND targeting them (email match in details)
    const byActor = db.listAuditLogByUser(id, limit, 0).rows; // [M10] new shape
    const byTarget = db.listAuditLogByTarget(u.email, limit);
    const seen = new Set();
    const merged = [...byActor, ...byTarget]
      .filter(e => { if (seen.has(e.id)) return false; seen.add(e.id); return true; })
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
      .slice(0, limit);
    res.json({ ok: true, entries: merged });
});

// ─── ADMIN: POST /auth/admin/force-logout — invalidate all sessions for a user ───
router.post('/admin/force-logout', (req, res) => {
    const guard = _adminGuard(req, res, 'users.force_logout'); if (!guard) return;
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    const normalEmail = email.toLowerCase().trim();
    const target = db.findUserByEmail(normalEmail);
    if (!target) return res.status(404).json({ error: 'User not found' });
    db.bumpTokenVersion(target.id);
    db.auditLog(guard.caller.id, 'ADMIN_FORCE_LOGOUT', { targetEmail: normalEmail, targetId: target.id }, req.ip);
    logger.info('AUTH', 'Admin forced logout', { target: _mask(normalEmail) });
    res.json({ ok: true });
});

// ─── ADMIN: POST /auth/admin/suspend — suspend with reason ───
router.post('/admin/suspend', (req, res) => {
    const guard = _adminGuard(req, res, 'users.block'); if (!guard) return;
    const { email, reason } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    const normalEmail = email.toLowerCase().trim();
    const target = db.findUserByEmail(normalEmail);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.role === 'admin') return res.status(400).json({ error: 'Cannot suspend admin' });
    const wasBlocked = target.status === 'blocked';
    db.setUserStatus(target.id, 'blocked');
    if (!wasBlocked) void accountEmails.sendAccountEmail('suspended', target.email);
    db.auditLog(guard.caller.id, 'ADMIN_SUSPEND_USER', { targetEmail: normalEmail, reason: reason || 'admin_suspend' }, req.ip);
    logger.info('AUTH', 'Admin suspended user', { target: _mask(normalEmail), reason });
    res.json({ ok: true });
});

// ─── ADMIN: GET /auth/admin/sessions — list active in-memory sessions ───
router.get('/admin/sessions', (req, res) => {
    const guard = _adminGuard(req, res, 'security.sessions'); if (!guard) return;
    const sessions = getActiveSessions();
    const userMap = {};
    try { db.listUsers().forEach(u => { userMap[u.id] = u; }); } catch (_) {}
    const enriched = sessions.map(s => {
        const u = userMap[s.userId];
        return {
            userId: s.userId,
            email: u?.email || '(unknown)',
            role: u?.role || 'user',
            status: u?.status || 'unknown',
            lastActive: new Date(s.lastActive).toISOString(),
            idleMs: Date.now() - s.lastActive,
        };
    }).sort((a, b) => a.idleMs - b.idleMs);
    res.json({ ok: true, sessions: enriched, count: enriched.length });
});

// ─── ADMIN: GET /auth/admin/audit/export — export audit log as CSV ───
router.get('/admin/audit/export', (req, res) => {
    const guard = _adminGuard(req, res, 'audit.export'); if (!guard) return;
    const limit = Math.min(parseInt(req.query.limit, 10) || 1000, 5000);
    const rows = db.listAuditLog(limit, 0).rows; // [M10] new shape
    const headers = ['id', 'created_at', 'user_id', 'action', 'ip', 'details'];
    const esc = (v) => {
        if (v == null) return '';
        const s = String(v).replace(/"/g, '""');
        return /[",\n]/.test(s) ? `"${s}"` : s;
    };
    const csv = [headers.join(','), ...rows.map(r => headers.map(h => esc(r[h])).join(','))].join('\n');
    const filename = `zeus-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
});

// ─── ADMIN: POST /auth/admin/note — add internal note (stored in audit_log) ───
router.post('/admin/note', (req, res) => {
    const guard = _adminGuard(req, res, 'users.edit'); if (!guard) return;
    const { email, note } = req.body;
    if (!email || !note) return res.status(400).json({ error: 'Email and note required' });
    const normalEmail = email.toLowerCase().trim();
    const target = db.findUserByEmail(normalEmail);
    if (!target) return res.status(404).json({ error: 'User not found' });
    db.auditLog(guard.caller.id, 'ADMIN_NOTE', { targetEmail: normalEmail, targetId: target.id, note: String(note).slice(0, 1000) }, req.ip);
    res.json({ ok: true });
});

// ─── ADMIN: POST /auth/admin/reset-password — generate temp password, bump token_version ───
router.post('/admin/reset-password', async (req, res) => {
    const guard = _adminGuard(req, res); if (!guard) return;
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    const normalEmail = email.toLowerCase().trim();
    const target = db.findUserByEmail(normalEmail);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.role === 'admin' && target.id !== guard.caller.id) {
        return res.status(400).json({ error: 'Cannot reset password for another admin' });
    }
    const tempPassword = crypto.randomBytes(9).toString('base64').replace(/[+/=]/g, '').slice(0, 12) + '!9';
    const hash = await bcrypt.hash(tempPassword, BCRYPT_ROUNDS);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    db.updatePassword(target.id, hash);
    db.addPasswordHistory(target.id, hash);
    db.setTempPasswordMeta(target.id, expiresAt);
    db.bumpTokenVersion(target.id);
    db.auditLog(guard.caller.id, 'ADMIN_RESET_PASSWORD', { targetEmail: normalEmail, targetId: target.id, expiresAt }, req.ip);
    _clearPasskeys(target.id, 'admin_reset_password', req.ip);
    // [2026-11-14] Omul afla ca parola i-a fost resetata. Parola temporara NU se
    // scrie in email: i-o da echipa, direct.
    void accountEmails.sendAccountEmail('admin_password_reset', normalEmail);
    res.json({ ok: true, tempPassword, expiresAt, note: 'Temp password expires in 1 hour. Communicate via secure channel; user must change on first login.' });
});

// [M7] Per-admin rate limit on bulk endpoint — limits damage from compromised admin
const _bulkRate = new Map(); // adminId → { count, resetAt }
const BULK_WINDOW = 60 * 1000; // 1 min
const BULK_MAX_CALLS = 3;      // 3 calls/min/admin
const BULK_MAX_IDS = 50;       // worst case: 150 actions/min/admin
setInterval(() => { const now = Date.now(); for (const [k, v] of _bulkRate) if (now > v.resetAt) _bulkRate.delete(k); }, 5 * 60 * 1000);

// ─── ADMIN: POST /auth/admin/bulk — bulk ops (force-logout / approve / block) ───
router.post('/admin/bulk', (req, res) => {
    const guard = _adminGuard(req, res); if (!guard) return;
    // [M7] Per-admin throttle
    const now = Date.now();
    let br = _bulkRate.get(guard.caller.id);
    if (!br || now > br.resetAt) { br = { count: 0, resetAt: now + BULK_WINDOW }; _bulkRate.set(guard.caller.id, br); }
    br.count++;
    if (br.count > BULK_MAX_CALLS) {
        db.auditLog(guard.caller.id, 'ADMIN_BULK_RATE_LIMITED', { count: br.count }, req.ip);
        return res.status(429).json({ error: 'Bulk rate limit: max ' + BULK_MAX_CALLS + ' calls/min' });
    }
    const { action, ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'ids[] required' });
    if (ids.length > BULK_MAX_IDS) return res.status(400).json({ error: 'Max ' + BULK_MAX_IDS + ' ids per request' });
    const allowed = ['force-logout', 'approve', 'block', 'unblock'];
    if (!allowed.includes(action)) return res.status(400).json({ error: 'Unknown action' });
    const results = { ok: 0, skipped: 0, errors: [] };
    for (const rawId of ids) {
        const id = parseInt(rawId, 10);
        if (!id) { results.skipped++; continue; }
        try {
            const u = db.findUserById(id);
            if (!u) { results.skipped++; continue; }
            if (u.role === 'admin' && u.id !== guard.caller.id) { results.skipped++; continue; }
            if (action === 'force-logout') { db.bumpTokenVersion(id); }
            else if (action === 'approve') { const wasApproved = !!u.approved; db.approveUser(u.email); if (!wasApproved) void accountEmails.sendAccountEmail('approved', u.email); }
            else if (action === 'block') { const was = u.status === 'blocked'; db.setUserStatus(u.id, 'blocked'); if (!was) void accountEmails.sendAccountEmail('suspended', u.email); }
            else if (action === 'unblock') { const was = u.status === 'blocked'; db.setUserStatus(u.id, 'active'); if (was) void accountEmails.sendAccountEmail('restored', u.email); }
            results.ok++;
        } catch (err) { results.errors.push({ id, error: err.message }); }
    }
    db.auditLog(guard.caller.id, 'ADMIN_BULK_' + action.toUpperCase().replace('-', '_'), { ids, results }, req.ip);
    res.json({ ok: true, results });
});

// ─── ADMIN: GET /auth/admin/modules — module status snapshot ───
router.get('/admin/modules', (req, res) => {
    const guard = _adminGuard(req, res); if (!guard) return;
    let MF = null;
    try { MF = require('../migrationFlags'); } catch (_) {}
    const modules = [
        // [PANEL-LABELS 2026-06-12] AT execution migrated server-side under the
        // SP2-b cutover flag SERVER_AT_FULL_OWNERSHIP (the legacy SERVER_AT flag
        // was never flipped, so the panel wrongly showed "client"). Treat full
        // server ownership as server-side.
        { key: 'at',        name: 'AutoTrade',   location: (MF?.SERVER_AT || MF?.SERVER_AT_FULL_OWNERSHIP) ? 'server' : (MF?.CLIENT_AT ? 'client' : 'off'),
          state: MF?.SERVER_AT || MF?.SERVER_AT_FULL_OWNERSHIP || MF?.CLIENT_AT ? 'ok' : 'off' },
        { key: 'brain',     name: 'Brain',       location: MF?.SERVER_BRAIN ? 'server' : (MF?.CLIENT_BRAIN ? 'client' : 'off'),
          state: MF?.SERVER_BRAIN || MF?.CLIENT_BRAIN ? 'ok' : 'off' },
        { key: 'marketData',name: 'Market Feed', location: MF?.SERVER_MARKET_DATA ? 'server' : 'client',
          state: 'ok' },
        { key: 'websocket', name: 'WebSocket',   location: 'server', state: 'ok' },
        { key: 'database',  name: 'Database',    location: 'server', state: 'ok' },
        { key: 'audit',     name: 'Audit Log',   location: 'server', state: 'ok' },
    ];
    try {
        const audit = db.listAuditLog(1, 0).rows; // [M10] new shape
        modules.find(m => m.key === 'audit').lastEvent = audit[0]?.created_at || null;
    } catch (_) {}
    res.json({ ok: true, modules, uptime: process.uptime(), checkedAt: new Date().toISOString() });
});

// ─── ADMIN: GET /auth/admin/flags — current migration flags ───
router.get('/admin/flags', (req, res) => {
    const guard = _adminGuard(req, res); if (!guard) return;
    let MF = null;
    try { MF = require('../migrationFlags'); } catch (_) { return res.status(500).json({ error: 'migrationFlags unavailable' }); }
    const defaults = MF.DEFAULTS || {};
    const current = MF.getAll();
    const flags = Object.keys(defaults).map(key => ({
        key,
        value: current[key],
        default: defaults[key],
        changed: current[key] !== defaults[key],
        // [P1 2026-06-06] UI renders protected flags read-only.
        protected: PROTECTED_FLAGS.has(key) || undefined,
    }));
    res.json({ ok: true, flags });
});

// [P1 2026-06-06] REAL-money master switches must NEVER be one-tap toggles in
// the admin panel — they flip ONLY via the formal operator procedure (review +
// phantom-check, at the console). Fail-closed blocklist; attempts are audited.
const PROTECTED_FLAGS = new Set(['_SRV_POS_REAL_ENABLED', '_USERDATA_STREAM_REAL_ENABLED']);

// ─── ADMIN: POST /auth/admin/flags — toggle a migration flag ───
router.post('/admin/flags', (req, res) => {
    const guard = _adminGuard(req, res); if (!guard) return;
    const { key, value } = req.body;
    if (typeof key !== 'string' || typeof value !== 'boolean') return res.status(400).json({ error: 'key:string and value:boolean required' });
    // [P1 2026-06-06] Fail-closed: REAL master switches refuse the admin route.
    if (PROTECTED_FLAGS.has(key)) {
        try { db.auditLog(guard.caller.id, 'ADMIN_FLAG_TOGGLE_BLOCKED', { key, requested: value, reason: 'protected — operator procedure only' }, req.ip); } catch (_) {}
        return res.status(403).json({ error: 'Flag protected — REAL execution flips only via the formal operator procedure, not the admin panel' });
    }
    let MF = null;
    try { MF = require('../migrationFlags'); } catch (_) { return res.status(500).json({ error: 'migrationFlags unavailable' }); }
    try {
        const before = MF.getAll()[key];
        MF.set(key, value);
        const after = MF.getAll()[key];
        db.auditLog(guard.caller.id, 'ADMIN_FLAG_TOGGLE', { key, before, requested: value, after }, req.ip);
        res.json({ ok: true, flags: MF.getAll() });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// ─── CHANGE PASSWORD: Step 1 — request code ───
router.post('/change-password/request', async (req, res) => {
    if (!_checkLoginRate(req.ip)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'Not authenticated' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const user = db.findUserByEmail(decoded.email);
        if (!user) return res.status(404).json({ error: 'User not found' });

        const { currentPassword } = req.body;
        if (!currentPassword) return res.status(400).json({ error: 'Current password is required' });

        const valid = await bcrypt.compare(currentPassword, user.password_hash);
        if (!valid) {
            db.auditLog(user.id, 'CHANGE_PASSWORD_FAILED', { reason: 'wrong_current_password' }, req.ip);
            return res.status(401).json({ error: 'Current password is incorrect' });
        }

        const code = _generateCode();
        pendingCodes.set('chpw_' + decoded.email, {
            code,
            userId: user.id,
            attempts: 0,
            expiresAt: Date.now() + CODE_TTL
        });

        const sent = await _sendCode(decoded.email, code, 'change_password');
        if (!sent) {
            pendingCodes.delete('chpw_' + decoded.email);
            return res.status(503).json({ error: 'Could not send the code. Please try again later.' });
        }

        db.auditLog(user.id, 'CHANGE_PASSWORD_REQUESTED', {}, req.ip);
        res.json({ ok: true, message: 'A code was sent to your email.' });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

// ─── CHANGE PASSWORD: Step 2 — verify code & update ───
router.post('/change-password/confirm', async (req, res) => {
    if (!_checkLoginRate(req.ip)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'Not authenticated' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const user = db.findUserByEmail(decoded.email);
        if (!user) return res.status(404).json({ error: 'User not found' });

        const { code, newPassword } = req.body;
        if (!code || !newPassword) return res.status(400).json({ error: 'Code and new password are required' });
        var _pwErr2 = _validatePassword(newPassword);
        if (_pwErr2) return res.status(400).json({ error: _pwErr2 });
        if (await _pwnedPassword(newPassword)) return res.status(400).json({ error: PWNED_MSG });

        const key = 'chpw_' + decoded.email;
        const pending = pendingCodes.get(key);
        if (!pending) return res.status(400).json({ error: 'No active code. Request a new one.' });

        if (Date.now() > pending.expiresAt) {
            pendingCodes.delete(key);
            return res.status(400).json({ error: 'The code has expired. Request a new one.' });
        }

        pending.attempts++;
        if (pending.attempts > 5) {
            pendingCodes.delete(key);
            return res.status(429).json({ error: 'Too many attempts. Request a new code.' });
        }

        if (String(code).length !== 6 || !crypto.timingSafeEqual(Buffer.from(String(code)), Buffer.from(String(pending.code)))) {
            return res.status(400).json({ error: 'Incorrect code. You have ' + (5 - pending.attempts) + ' attempts left.' });
        }

        // Code valid — check password history (last 5)
        const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
        const history = db.getPasswordHistory(user.id);
        for (const oldHash of history) {
            if (await bcrypt.compare(newPassword, oldHash)) {
                return res.status(400).json({ error: 'You cannot reuse one of your last 5 passwords.' });
            }
        }

        // Update password + record in history + invalidate old sessions
        db.updatePassword(user.id, newHash);
        db.addPasswordHistory(user.id, newHash);
        db.clearTempPasswordMeta(user.id);
        db.bumpTokenVersion(user.id);
        pendingCodes.delete(key);

        // Re-issue JWT with new tokenVersion so current session stays valid
        const freshUser = db.findUserById(user.id);
        const newToken = jwt.sign(
            { id: user.id, email: decoded.email, role: decoded.role, tokenVersion: freshUser.token_version },
            JWT_SECRET, { expiresIn: JWT_EXPIRY }
        );
        _setAuthCookie(res, newToken, user.id);

        db.auditLog(user.id, 'CHANGE_PASSWORD_SUCCESS', {}, req.ip);
        // [b473] avertizare de securitate si in plic
        try { require('../services/inbox').post({ userId: user.id, kind: 'account', title: 'Your password was changed', body: 'If this was not you, reset your password now and contact support.', link: 'support' }); } catch (_) { /* */ }
        // [2026-11-14] Confirmare: daca altcineva a schimbat parola, omul afla.
        void accountEmails.sendAccountEmail('password_changed', decoded.email);
        logger.info('AUTH', 'Password changed', { email: _mask(decoded.email) });
        res.json({ ok: true, message: 'Your password has been changed successfully.' });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

// ─── CHANGE EMAIL: Step 1 — request code ───
router.post('/change-email/request', async (req, res) => {
    if (!_checkLoginRate(req.ip)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'Not authenticated' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const user = db.findUserByEmail(decoded.email);
        if (!user) return res.status(404).json({ error: 'User not found' });

        const { currentPassword, newEmail } = req.body;
        if (!currentPassword) return res.status(400).json({ error: 'Current password is required' });
        if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
            return res.status(400).json({ error: 'Invalid email address' });
        }

        const normalised = newEmail.toLowerCase().trim();
        if (normalised === decoded.email.toLowerCase()) {
            return res.status(400).json({ error: 'The new email is the same as your current one.' });
        }

        const existing = db.findUserByEmail(normalised);
        if (existing) return res.status(409).json({ error: 'This email address is already in use.' });

        const valid = await bcrypt.compare(currentPassword, user.password_hash);
        if (!valid) {
            db.auditLog(user.id, 'CHANGE_EMAIL_FAILED', { reason: 'wrong_password' }, req.ip);
            return res.status(401).json({ error: 'Current password is incorrect' });
        }

        const code = _generateCode();
        pendingCodes.set('chem_' + decoded.email, {
            code,
            userId: user.id,
            newEmail: normalised,
            attempts: 0,
            expiresAt: Date.now() + CODE_TTL
        });

        const sent = await _sendCode(normalised, code, 'change_email');
        if (!sent) {
            pendingCodes.delete('chem_' + decoded.email);
            return res.status(503).json({ error: 'Could not send the code. Please try again later.' });
        }

        db.auditLog(user.id, 'CHANGE_EMAIL_REQUESTED', { newEmail: normalised }, req.ip);
        res.json({ ok: true, message: 'A code was sent to your new email address.' });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

// ─── CHANGE EMAIL: Step 2 — verify code & update ───
router.post('/change-email/confirm', async (req, res) => {
    if (!_checkLoginRate(req.ip)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'Not authenticated' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const user = db.findUserByEmail(decoded.email);
        if (!user) return res.status(404).json({ error: 'User not found' });

        const { code } = req.body;
        if (!code) return res.status(400).json({ error: 'The code is required' });

        const key = 'chem_' + decoded.email;
        const pending = pendingCodes.get(key);
        if (!pending) return res.status(400).json({ error: 'No active code. Request a new one.' });

        if (Date.now() > pending.expiresAt) {
            pendingCodes.delete(key);
            return res.status(400).json({ error: 'The code has expired. Request a new one.' });
        }

        pending.attempts++;
        if (pending.attempts > 5) {
            pendingCodes.delete(key);
            return res.status(429).json({ error: 'Too many attempts. Request a new code.' });
        }

        if (String(code).length !== 6 || !crypto.timingSafeEqual(Buffer.from(String(code)), Buffer.from(String(pending.code)))) {
            return res.status(400).json({ error: 'Incorrect code. You have ' + (5 - pending.attempts) + ' attempts left.' });
        }

        // Atomic check + update in transaction
        const emailResult = db.atomicEmailUpdate(user.id, pending.newEmail);
        if (!emailResult.ok) {
            pendingCodes.delete(key);
            return res.status(409).json({ error: emailResult.error });
        }
        pendingCodes.delete(key);
        // [2026-11-27] Un cod de resetare cerut pe adresa VECHE nu mai are voie sa schimbe parola.
        for (const [k, v] of pendingCodes) { if (k.startsWith('fgpw_') && v && v.userId === user.id) pendingCodes.delete(k); }

        // Issue new JWT with updated email (preserve tokenVersion)
        const newToken = jwt.sign(
            { id: user.id, email: pending.newEmail, role: user.role, tokenVersion: user.token_version || 1 },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRY } // [SC-02] use constant instead of hardcoded
        );
        _setAuthCookie(res, newToken, user.id); // [bug#3] refresh zeus_uid companion cookie too

        // Anunt catre adresa VECHE (nu spune care e cea noua).
        void accountEmails.sendAccountEmail('email_changed', decoded.email);

        db.auditLog(user.id, 'CHANGE_EMAIL_SUCCESS', { oldEmail: decoded.email, newEmail: pending.newEmail }, req.ip);
        logger.info('AUTH', 'Email changed', { from: _mask(decoded.email), to: _mask(pending.newEmail) });
        res.json({ ok: true, message: 'Your email address has been changed.' });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

// ─── FORGOT PASSWORD: Step 1 — request code (no login needed) ───
router.post('/forgot-password/request', async (req, res) => {
    if (!_checkLoginRate(req.ip)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    if (!(await _turnstileOk(req))) return res.status(403).json(_TURNSTILE_FAIL);
    const email = (req.body.email || '').toLowerCase().trim(); // [S13] normalize
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const user = db.findUserByEmail(email);
    // Always return success (don't reveal if email exists)
    if (!user) return res.json({ ok: true, message: 'If the email exists, you will receive a code.' });

    // [2026-11-27] Nici conturile BLOCATE (pe 25 nov un cont-bot blocat si-a resetat parola din inbox-ul
    // public mailinator), nici adresele temporare nu primesc cod.
    if (user.status === 'banned' || user.status === 'blocked' || authGuard.isDisposableEmail(email)
        || (user.banned_until && new Date(user.banned_until) > new Date())) {
        return res.json({ ok: true, message: 'If the email exists, you will receive a code.' });
    }
    // [2026-11-27] Limita pe CONT, nu doar pe IP: atacul a venit din zeci de IP-uri (38 de cereri pe un cont).
    if (!authGuard.hit(db, 'fgpw_user', user.id, FGPW_USER_MAX, FGPW_USER_WINDOW)) {
        db.auditLog(user.id, 'FORGOT_PASSWORD_THROTTLED', {}, req.ip);
        return res.json({ ok: true, message: 'If the email exists, you will receive a code.' });
    }

    const code = _generateCode();
    pendingCodes.set('fgpw_' + email.toLowerCase().trim(), {
        code,
        userId: user.id,
        attempts: 0,
        expiresAt: Date.now() + CODE_TTL
    });

    const sent = await _sendCode(email, code, 'forgot_password');
    if (!sent) {
        pendingCodes.delete('fgpw_' + email.toLowerCase().trim());
        return res.status(503).json({ error: 'Could not send the code. Please try again later.' });
    }

    db.auditLog(user.id, 'FORGOT_PASSWORD_REQUESTED', {}, req.ip);
    logger.info('AUTH', 'Forgot password code sent', { email: _mask(email) });
    res.json({ ok: true, message: 'If the email exists, you will receive a code.' });
});

// ─── FORGOT PASSWORD: Step 2 — verify code & set new password ───
router.post('/forgot-password/confirm', async (req, res) => {
    if (!_checkLoginRate(req.ip)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) return res.status(400).json({ error: 'Email, code and new password are required' });
    var _pwErr3 = _validatePassword(newPassword);
    if (_pwErr3) return res.status(400).json({ error: _pwErr3 });
    if (await _pwnedPassword(newPassword)) return res.status(400).json({ error: PWNED_MSG });

    const key = 'fgpw_' + email.toLowerCase().trim();
    const pending = pendingCodes.get(key);
    if (!pending) return res.status(400).json({ error: 'No active code. Request a new one.' });

    if (Date.now() > pending.expiresAt) {
        pendingCodes.delete(key);
        return res.status(400).json({ error: 'The code has expired. Request a new one.' });
    }

    pending.attempts++;
    if (pending.attempts > MAX_ATTEMPTS) {
        pendingCodes.delete(key);
        return res.status(429).json({ error: 'Too many attempts. Request a new code.' });
    }

    if (String(code).length !== 6 || !crypto.timingSafeEqual(Buffer.from(String(code)), Buffer.from(String(pending.code)))) {
        return res.status(400).json({ error: 'Incorrect code. You have ' + (MAX_ATTEMPTS - pending.attempts) + ' attempts left.' });
    }

    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    const history = db.getPasswordHistory(pending.userId);
    for (const oldHash of history) {
        if (await bcrypt.compare(newPassword, oldHash)) {
            return res.status(400).json({ error: 'You cannot reuse one of your last 5 passwords.' });
        }
    }

    db.updatePassword(pending.userId, newHash);
    db.addPasswordHistory(pending.userId, newHash);
    db.clearTempPasswordMeta(pending.userId);
    db.bumpTokenVersion(pending.userId);
    pendingCodes.delete(key);

    db.auditLog(pending.userId, 'FORGOT_PASSWORD_SUCCESS', {}, req.ip);
    _clearPasskeys(pending.userId, 'forgot_password', req.ip);
    // [2026-11-14] Confirmare pe adresa CONTULUI (din baza), nu pe cea din cerere.
    try {
        const owner = db.findUserById(pending.userId);
        if (owner && owner.email) void accountEmails.sendAccountEmail('password_reset', owner.email);
    } catch (_) { /* confirmarea nu blocheaza resetarea */ }
    logger.info('AUTH', 'Password reset via forgot-password', { email: _mask(email) });
    res.json({ ok: true, message: 'Your password has been reset successfully. You can now sign in.' });
});

// ─── CLOSE ACCOUNT: Step 1 — request code ───
router.post('/close-account/request', async (req, res) => {
    if (!_checkLoginRate(req.ip)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'Not authenticated' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const user = db.findUserByEmail(decoded.email);
        if (!user) return res.status(404).json({ error: 'User not found' });

        const { currentPassword } = req.body;
        if (!currentPassword) return res.status(400).json({ error: 'Current password is required' });

        const valid = await bcrypt.compare(currentPassword, user.password_hash);
        if (!valid) {
            db.auditLog(user.id, 'CLOSE_ACCOUNT_FAILED', { reason: 'wrong_password' }, req.ip);
            return res.status(401).json({ error: 'Current password is incorrect' });
        }

        if (user.role === 'admin') {
            return res.status(403).json({ error: 'The administrator account cannot be deleted.' });
        }

        const code = _generateCode();
        pendingCodes.set('clac_' + decoded.email, {
            code,
            userId: user.id,
            attempts: 0,
            expiresAt: Date.now() + CODE_TTL
        });

        const sent = await _sendCode(decoded.email, code, 'close_account');
        if (!sent) {
            pendingCodes.delete('clac_' + decoded.email);
            return res.status(503).json({ error: 'Could not send the code. Please try again later.' });
        }

        db.auditLog(user.id, 'CLOSE_ACCOUNT_REQUESTED', {}, req.ip);
        res.json({ ok: true, message: 'A code was sent to your email.' });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

// ─── CLOSE ACCOUNT: Step 2 — verify code & delete ───
router.post('/close-account/confirm', async (req, res) => {
    if (!_checkLoginRate(req.ip)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'Not authenticated' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const user = db.findUserByEmail(decoded.email);
        if (!user) return res.status(404).json({ error: 'User not found' });

        if (user.role === 'admin') {
            return res.status(403).json({ error: 'The administrator account cannot be deleted.' });
        }

        const { code } = req.body;
        if (!code) return res.status(400).json({ error: 'The code is required' });

        const key = 'clac_' + decoded.email;
        const pending = pendingCodes.get(key);
        if (!pending) return res.status(400).json({ error: 'No active code. Request a new one.' });

        if (Date.now() > pending.expiresAt) {
            pendingCodes.delete(key);
            return res.status(400).json({ error: 'The code has expired. Request a new one.' });
        }

        pending.attempts++;
        if (pending.attempts > MAX_ATTEMPTS) {
            pendingCodes.delete(key);
            return res.status(429).json({ error: 'Too many attempts. Request a new code.' });
        }

        if (String(code).length !== 6 || !crypto.timingSafeEqual(Buffer.from(String(code)), Buffer.from(String(pending.code)))) {
            return res.status(400).json({ error: 'Incorrect code. You have ' + (MAX_ATTEMPTS - pending.attempts) + ' attempts left.' });
        }

        // Delete user and all associated data
        pendingCodes.delete(key);
        db.disconnectExchange(user.id);
        db.deleteUser(decoded.email, 'none'); // 'none' allows deleting any role except admin (enforced above)

        // Clear sync data files
        const syncDir = require('path').join(__dirname, '..', '..', 'data', 'sync_user');
        const fs = require('fs');
        try { fs.unlinkSync(require('path').join(syncDir, user.id + '_state.json')); } catch (_) { }
        try { fs.unlinkSync(require('path').join(syncDir, user.id + '_journal.json')); } catch (_) { }

        // Clear auth cookie
        res.clearCookie('zeus_token', { path: '/' });
        res.clearCookie('zeus_uid', { path: '/' });

        db.auditLog(user.id, 'CLOSE_ACCOUNT_SUCCESS', { email: decoded.email }, req.ip);
        void accountEmails.sendAccountEmail('account_closed', decoded.email);
        logger.info('AUTH', 'Account closed', { email: _mask(decoded.email) });
        res.json({ ok: true, message: 'Your account has been deleted. You will be redirected.' });
    } catch (err) {
        res.status(401).json({ error: 'Token invalid' });
    }
});

// ─── Export JWT_SECRET for middleware ───
router.JWT_SECRET = JWT_SECRET;

// ─── PIN Lock — Server-Side Per-User ───

// SET / CHANGE PIN
router.post('/pin/set', async (req, res) => {
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'session_invalid' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const user = db.findUserById(decoded.id);
        if (!user || user.status !== 'active') return res.status(401).json({ error: 'session_invalid' });
        const { pin, currentPin } = req.body;
        if (!pin || typeof pin !== 'string' || pin.length < 4 || pin.length > 8) {
            return res.status(400).json({ error: 'PIN must be 4–8 characters' });
        }
        // [BATCH3-S] If PIN already set, require currentPin re-entry before overwrite.
        const existingHash = db.getUserPin(user.id);
        if (existingHash) {
            if (!currentPin || typeof currentPin !== 'string') {
                return res.status(400).json({ error: 'current_pin_required' });
            }
            const validCurrent = await bcrypt.compare(currentPin, existingHash);
            if (!validCurrent) {
                db.auditLog(user.id, 'PIN_CHANGE_FAILED', { reason: 'wrong_current_pin' }, req.ip);
                return res.status(401).json({ error: 'invalid_current_pin' });
            }
        }
        const hash = await bcrypt.hash(pin, BCRYPT_ROUNDS);
        db.setUserPin(user.id, hash);
        db.auditLog(user.id, existingHash ? 'PIN_CHANGED' : 'PIN_SET', {}, req.ip);
        logger.info('AUTH', existingHash ? 'PIN changed' : 'PIN set', { email: _mask(user.email) });
        res.json({ ok: true });
    } catch (err) { res.status(401).json({ error: 'session_invalid' }); }
});

// VERIFY PIN (unlock)
router.post('/pin/verify', async (req, res) => {
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'session_invalid' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const user = db.findUserById(decoded.id);
        if (!user || user.status !== 'active') return res.status(401).json({ error: 'session_invalid' });

        // [M9] PIN rate limit per user — exponential backoff
        const now = Date.now();
        let pa = pinAttempts.get(user.id);
        if (pa && now < pa.resetAt && pa.count >= PIN_MAX) {
            const remainMs = pa.resetAt - now;
            return res.status(429).json({ error: 'pin_rate_limited', retryAfterMs: remainMs });
        }

        const storedHash = db.getUserPin(user.id);
        if (!storedHash) return res.status(400).json({ error: 'pin_not_set' }); // [SC-09]
        const { pin } = req.body;
        if (!pin || typeof pin !== 'string') return res.status(400).json({ error: 'invalid_pin' });
        const valid = await bcrypt.compare(pin, storedHash);
        if (valid) {
            pinAttempts.delete(user.id);
            res.json({ ok: true });
        } else {
            // [M9] Exponential backoff — bump lockout level each time PIN_MAX is reached.
            if (!pa || now > pa.resetAt) {
                const prevLvl = (pa && pa.lockoutLevel != null) ? pa.lockoutLevel : -1;
                const lvl = Math.min(prevLvl + 1, PIN_LOCKOUT_LEVELS.length - 1);
                pa = { count: 0, resetAt: now + PIN_LOCKOUT_LEVELS[lvl], lockoutLevel: lvl };
                pinAttempts.set(user.id, pa);
            }
            pa.count++;
            db.auditLog(user.id, 'PIN_VERIFY_FAILED', { attempts: pa.count, lockoutLevel: pa.lockoutLevel }, req.ip);
            res.status(401).json({ ok: false, error: 'invalid_pin' }); // [SC-09]
        }
    } catch (err) { res.status(401).json({ error: 'session_invalid' }); }
});

// REMOVE PIN
router.post('/pin/remove', async (req, res) => {
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'session_invalid' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const user = db.findUserById(decoded.id);
        if (!user || user.status !== 'active') return res.status(401).json({ error: 'session_invalid' });
        const storedHash = db.getUserPin(user.id);
        // Idempotent: if no PIN is set, consider it already removed.
        if (!storedHash) return res.json({ ok: true });
        // [BATCH3-S] Require current PIN re-entry before removal —
        // prevents shoulder-surfed sessions from disabling app lock silently.
        const { pin } = req.body || {};
        if (!pin || typeof pin !== 'string') {
            return res.status(400).json({ error: 'pin_required' });
        }
        const valid = await bcrypt.compare(pin, storedHash);
        if (!valid) {
            db.auditLog(user.id, 'PIN_REMOVE_FAILED', { reason: 'wrong_pin' }, req.ip);
            return res.status(401).json({ error: 'invalid_pin' });
        }
        db.clearUserPin(user.id);
        db.auditLog(user.id, 'PIN_REMOVED', {}, req.ip);
        logger.info('AUTH', 'PIN removed', { email: _mask(user.email) });
        res.json({ ok: true });
    } catch (err) { res.status(401).json({ error: 'session_invalid' }); }
});

// CHECK if PIN is set (lightweight, no PIN sent)
router.get('/pin/status', (req, res) => {
    const token = req.cookies && req.cookies.zeus_token;
    if (!token) return res.status(401).json({ error: 'session_invalid' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
        const user = db.findUserById(decoded.id);
        if (!user || user.status !== 'active') return res.status(401).json({ error: 'session_invalid' });
        const storedHash = db.getUserPin(user.id);
        res.json({ pinSet: !!storedHash });
    } catch (err) { res.status(401).json({ error: 'session_invalid' }); }
});

module.exports = router;
