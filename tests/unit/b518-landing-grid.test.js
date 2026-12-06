'use strict';
// [b518] Pagina de pornire: sectiune noua ZEUS GRID cu o masina de grid animata (canvas).
// Cinstit: e o ilustratie (preturi simulate), LIVE nu e promis ca pornit.
// Usor pe telefon: un singur canvas, ruleaza doar cand e pe ecran si tabul e vizibil, fara blur.
// Si cu „reduce motion" pornit (telefonul operatorului) — nu se opreste.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '../../public/login.html'), 'utf8');

const sec = (html.match(/<section class="zl-ch zl-grid"[\s\S]*?<\/section>/) || [''])[0];
const css = (html.match(/\/\* \[b518\] ZEUS GRID[\s\S]*?\/\* \[b518\] end \*\//) || [''])[0];
const js = (html.match(/\/\/ \[b518\] ZEUS GRID[\s\S]*?\/\/ \[b518\] end/) || [''])[0];

test('sectiunea exista, e marcata NEW si sta inaintea lui ARES Prime', () => {
    expect(sec).toMatch(/id="zl-grid-h"/);
    expect(sec).toMatch(/zl-new-tag">NEW</);
    expect(html.indexOf('id="zl-grid-h"')).toBeLessThan(html.indexOf('id="zl-new-h"'));
});

test('masina animata: canvas cu eticheta accesibila si nota ca e ilustratie', () => {
    expect(sec).toMatch(/<canvas[^>]*id="zgLand"[^>]*aria-label="[^"]+"/);
    expect(sec).toMatch(/Illustration/i);
});

test('cinstit despre medii: DEMO si TESTNET acum, LIVE dupa proba', () => {
    expect(sec).toMatch(/DEMO/);
    expect(sec).toMatch(/TESTNET/);
    expect(sec).toMatch(/LIVE[^<]*(after|once)[^<]*(proven|testnet)/i);
    expect(sec).not.toMatch(/guaranteed|risk-free|passive income/i);
});

test('usor: ruleaza doar pe ecran si cu tabul vizibil; fara blur; nu se opreste la reduce-motion', () => {
    expect(js).toMatch(/IntersectionObserver/);
    expect(js).toMatch(/visibilitychange/);
    expect(js).toMatch(/requestAnimationFrame/);
    expect(js).not.toMatch(/prefers-reduced-motion/);
    expect(css).not.toMatch(/blur\(/);
    expect(css).not.toMatch(/prefers-reduced-motion/);
});
