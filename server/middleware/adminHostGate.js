'use strict';
/**
 * [2026-11-27] Securitate etapa 2 — adminul pe un subdomeniu separat (ex. admin.zeus-terminal.com), cu
 * Cloudflare Access in fata lui (cod pe email inainte sa vezi pagina).
 *
 * INACTIV pana la `ADMIN_HOST=admin.zeus-terminal.com` in .env. Activ: /auth/admin/* si /api/admin/*
 * raspund 404 pe ORICE alt domeniu — altfel Access s-ar ocoli prin domeniul principal.
 * Hostul se ia din antetul Host (nginx: `proxy_set_header Host $host`), NU din X-Forwarded-Host
 * (cu `trust proxy` Express l-ar crede, iar oricine il poate trimite).
 * Pasii pentru operator sunt in Book (2026-11-27, „Admin separat").
 */
const ADMIN_PATHS = ['/auth/admin/', '/api/admin/'];
// [2026-11-29] b448: si casuta de suport a adminului (mesajele utilizatorilor). Atentie:
// /api/support/thread FARA id e firul propriu al utilizatorului si ramane pe domeniul principal.
const ADMIN_PATTERNS = [/^\/api\/support\/inbox(\/|$)/, /^\/api\/support\/thread\/[^/]+/, /^\/api\/support\/reply(\/|$)/, /^\/api\/inbox\/broadcast(\/|$)/]; // [b471] anunturile doar de pe domeniul de admin

function adminHostOf(env) {
    const h = String((env && env.ADMIN_HOST) || '').trim().toLowerCase();
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) ? h : null;
}

const _hostOfReq = (req) => String((req.headers && req.headers.host) || '').toLowerCase().replace(/:\d+$/, '');

/** Panoul de admin se arata pe domeniul acesta? Fara ADMIN_HOST: peste tot. */
function isAdminPanelHost(req, env) {
    const want = adminHostOf(env);
    return !want || _hostOfReq(req) === want;
}

function createAdminHostGate(getHost) {
    return function adminHostGate(req, res, next) {
        const want = getHost();
        if (!want) return next();
        // Express potriveste rutele fara sa tina cont de litere mari/mici — poarta la fel, altfel
        // /auth/ADMIN/... trecea pe domeniul principal.
        const p = String(req.path || '').toLowerCase();
        if (!ADMIN_PATHS.some((x) => p.startsWith(x) || p === x.slice(0, -1)) && !ADMIN_PATTERNS.some((re) => re.test(p))) return next();
        if (_hostOfReq(req) === want) return next();
        return res.status(404).json({ error: 'Not found' });
    };
}

module.exports = { createAdminHostGate, adminHostOf, isAdminPanelHost, ADMIN_PATHS };
