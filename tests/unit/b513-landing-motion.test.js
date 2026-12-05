// [b513] Telefonul operatorului are „reduce motion" pornit → robotul 3D, pozele si etichetele
// de pe pagina de pornire stateau pe loc. Le lasam sa se miste mereu.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '../../public/login.html'), 'utf8');

describe('pagina de pornire se misca si cu „reduce motion"', () => {
  test('scriptul nu mai opreste robotul dupa setarea telefonului', () => {
    expect(html).not.toMatch(/const reduce = !!\(window\.matchMedia/);
    expect(html).toMatch(/const reduce = false/);
  });
  test('CSS-ul nu mai opreste robotul si etichetele', () => {
    expect(html).not.toMatch(/\.zh-chip, \.zh-robot-svg, \.zh-robot-svg \* \{ animation: none !important \}/);
  });
});
