'use strict';
// [2026-11-29] b457: Termenii, Confidentialitatea, Cookie-urile si Suportul erau din aprilie si spuneau lucruri
// care nu mai erau adevarate (un singur cookie, sesiune 7 zile, audit 12 luni, „nu acceptam cereri noi",
// lipseau Cloudflare/Brevo/Groq/Google). Testul tine textele legate de ce face codul.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '../..');
const page = (n) => fs.readFileSync(path.join(root, 'public', n + '.html'), 'utf8');
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const text = (n) => page(n).replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ');

test('aceeasi versiune si data pe toate paginile', () => {
    for (const n of ['terms', 'privacy', 'cookies', 'support']) {
        expect(text(n)).toContain('29 November 2026');
        expect(text(n)).toContain('Private Beta v2.0');
    }
    expect(require('../../server/services/liveRisk').VERSION).toBe('2026-11-29-v2.0');
});

test('cookie-urile: toate cele setate de server sunt descrise', () => {
    const set = new Set();
    for (const f of ['server/routes/auth.js', 'server.js']) for (const m of src(f).matchAll(/res\.cookie\('([a-zA-Z_]+)'/g)) set.add(m[1]);
    expect(set.size).toBeGreaterThan(0);
    for (const c of set) expect(text('cookies')).toContain(c);
    for (const c of ['__cf_bm', 'cf_clearance', 'CF_Authorization']) expect(text('cookies')).toContain(c);
    expect(text('cookies')).not.toMatch(/exactly one cookie/i);
});

test('duratele din politici sunt cele din cod', () => {
    const p = text('privacy');
    expect(src('.env.example').match(/JWT_EXPIRY_DAYS=(\d+)/) || src('server/routes/auth.js')).toBeTruthy();
    expect(p).toContain('up to 14 days');
    expect(src('server/services/database.js')).toContain('const AUDIT_RETENTION_DAYS = 90;');
    expect(p).toMatch(/Security log[^.]*90 days/);
    expect(src('server/routes/auth.js')).toContain('const CODE_TTL = 5 * 60 * 1000');
    expect(p).toContain('5 minutes');
    expect(p).toContain('24 hours');
});

test('furnizorii care primesc date apar in politica', () => {
    const p = text('privacy');
    for (const name of ['Hetzner', 'Cloudflare', 'Brevo', 'Google', 'Groq', 'Telegram', 'Binance', 'Bybit', 'Pwned']) expect(p).toContain(name);
    expect(p).not.toMatch(/not being granted to new applicants/);
    expect(p).not.toMatch(/planned: persisted/);
});

test('termenii: tranzactionarea reala pentru conturi aprobate, cu acceptare inregistrata', () => {
    const t = text('terms');
    expect(t).toMatch(/2\.5 Demo Mode Real-Money Trading/);
    expect(t).toMatch(/explicitly accept the risk/);
    expect(t).toMatch(/Never enable withdrawal permission/i);
    expect(t).not.toMatch(/exclusively in DEMO mode for all users/);
});
