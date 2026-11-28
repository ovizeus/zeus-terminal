'use strict';
// [2026-11-28] „Sign in with a passkey" era aproape invizibil (raportat cu poza de pe telefon):
// butonul mostenea textul inchis #080c14 al butonului principal, dar avea fundal transparent.
// Ambele pagini de login (statica + React) trebuie sa-i dea clasa proprie, cu text deschis.
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');

function passkeyColor(css) {
    const m = /\.main-btn\.passkey-btn\s*\{([^}]*)\}/.exec(css);
    if (!m) return null;
    const c = /(?:^|;)\s*color:\s*([^;]+)/.exec(m[1]);
    return c ? c[1].trim().toLowerCase() : null;
}

describe('butonul de passkey se vede', () => {
    test('login.html: clasa proprie, fara stilul inline care lasa textul inchis', () => {
        const html = read('public/login.html');
        expect(html).toMatch(/id="passkeyBtn"[^>]*|class="main-btn passkey-btn" id="passkeyBtn"/);
        expect(html).toContain('class="main-btn passkey-btn" id="passkeyBtn"');
        expect(html).not.toMatch(/id="passkeyBtn"[^>]*currentColor/);
        const col = passkeyColor(html);
        expect(col).toBeTruthy();
        expect(col).not.toBe('#080c14');
    });
    test('LoginPage.tsx (React): aceeasi clasa si culoare in login.css', () => {
        const tsx = read('client/src/components/auth/LoginPage.tsx');
        expect(tsx).toContain('className="main-btn passkey-btn" id="passkeyBtn"');
        expect(tsx).not.toMatch(/id="passkeyBtn"[\s\S]{0,200}currentColor/);
        const col = passkeyColor(read('client/src/components/auth/login.css'));
        expect(col).toBeTruthy();
        expect(col).not.toBe('#080c14');
    });
});
