'use strict';
// [b517] Pe pagina de pornire, cand robotul arata cu mana in stanga, mana si lumina ei ieseau
// din panza (cat cutia robotului) si erau taiate drept. Panza e acum mai lata spre stanga, iar
// camera e mutata cu setViewOffset ca robotul sa ramana exact in acelasi loc si la aceeasi marime.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '../../public/login.html'), 'utf8');

test('panza robotului se intinde spre stanga si nu prinde apasarile', () => {
    const rule = html.match(/\.zh-robot canvas \{[^}]*\}/)[0];
    expect(rule).toMatch(/left:\s*-45%/);
    expect(rule).toMatch(/width:\s*145% !important/);
    expect(rule).toMatch(/pointer-events:\s*none/);
});

test('camera pastreaza robotul pe loc (setViewOffset cu aceeasi rezerva)', () => {
    expect(html).toMatch(/const ROBOT_PAD_L = 0\.45;/);
    expect(html).toMatch(/renderer\.setSize\(r\.width \* \(1 \+ ROBOT_PAD_L\), r\.height, false\)/);
    expect(html).toMatch(/camera\.setViewOffset\(r\.width, r\.height, -ROBOT_PAD_L \* r\.width, 0, r\.width \* \(1 \+ ROBOT_PAD_L\), r\.height\)/);
});
