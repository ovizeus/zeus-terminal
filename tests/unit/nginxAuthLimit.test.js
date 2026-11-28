'use strict';
// [2026-11-28] Limita nginx de 10/min de pe /auth/ numara si citirile aplicatiei: dupa cateva
// GET /auth/pin/status, si login-ul / PIN-ul erau refuzate (503). Strict ramane pe TRIMITERI
// (si pe check-ref, cautare publica); citirile au limita lor, mai larga.
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '../../scripts/nginx');
const conf = fs.readFileSync(path.join(dir, 'zeus-security-headers.conf'), 'utf8');
const site = fs.readFileSync(path.join(dir, 'zeus-terminal.site.conf'), 'utf8');

describe('limita nginx pe /auth/', () => {
    test('trimiterile raman la 10/min, citirile au zona separata', () => {
        expect(conf).toMatch(/limit_req_zone \$zt_auth_strict_key zone=zeus_auth_w:10m rate=10r\/m;/);
        expect(conf).toMatch(/limit_req_zone \$zt_auth_read_key zone=zeus_auth_r:10m rate=120r\/m;/);
    });
    test('doar GET/HEAD scapa de limita stricta; orice altceva e numarat; check-ref ramane strict', () => {
        const map = conf.slice(conf.indexOf('$zt_auth_strict_key {'), conf.indexOf('}', conf.indexOf('$zt_auth_strict_key {')));
        expect(map).toContain('"~*^(GET|HEAD):/auth/check-ref" $binary_remote_addr;');
        expect(map).toContain('"~^(GET|HEAD):"                 "";');
        expect(map).toMatch(/default\s+\$binary_remote_addr;/);
        expect(map.indexOf('check-ref')).toBeLessThan(map.indexOf('"~^(GET|HEAD):"'));
    });
    test('location /auth/ aplica amandoua limitele', () => {
        expect(site).toContain('limit_req zone=zeus_auth_w burst=5 nodelay;');
        expect(site).toContain('limit_req zone=zeus_auth_r burst=40 nodelay;');
    });
});
