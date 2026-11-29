'use strict';
// [2026-11-29] b458: scena cu robotul Zeus de pe pagina de pornire. Testul tine trei lucruri care s-ar strica
// fara sa se vada: fisierele pe care le cere scena exista, three.js e servit de noi (nu de pe alt site) si
// clasele/id-urile au prefixul zh- (altfel s-ar bate cu stilurile paginii: .chip, .phone, .screen exista deja).
const fs = require('fs');
const path = require('path');
const pub = path.join(__dirname, '../../public');
const page = fs.readFileSync(path.join(pub, 'login.html'), 'utf8');

test('scena sta deasupra titlului si are fisierele ei', () => {
    expect(page.indexOf('id="zh-stage"')).toBeGreaterThan(0);
    expect(page.indexOf('id="zh-stage"')).toBeLessThan(page.indexOf('<header class="zl-hero">'));
    for (const f of ['assets/landing/three-r128.min.js', 'assets/landing/zt-logo.webp', 'assets/landing/mood-calm.webp', 'assets/landing/mood-alert.webp']) {
        expect(fs.existsSync(path.join(pub, f))).toBe(true);
    }
    expect(page).toContain("sc.src = '/assets/landing/three-r128.min.js'");
    expect(page).not.toMatch(/cdnjs\.cloudflare\.com\/ajax\/libs\/three/);
});

test('nimic din scena nu foloseste nume fara prefix', () => {
    const start = page.indexOf('<section class="zh-stage"');
    const html = page.slice(start, page.indexOf('</section>', start));
    for (const m of html.matchAll(/class="([^"]+)"/g)) for (const c of m[1].split(/\s+/)) expect(c.startsWith('zh-')).toBe(true);
    for (const m of html.matchAll(/id="([^"]+)"/g)) expect(m[1].startsWith('zh-')).toBe(true);
    const css = page.slice(page.indexOf('id="zh-hero-css"'), page.indexOf('</style>', page.indexOf('id="zh-hero-css"')));
    expect(css).not.toMatch(/:root/);
    for (const m of css.matchAll(/@keyframes ([\w-]+)/g)) expect(m[1].startsWith('zhk-')).toBe(true);
});
