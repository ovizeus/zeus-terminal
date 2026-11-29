'use strict';
// [2026-11-29] b457, cerut de operator: conturile aprobate (prieteni cu acces complet) pot tranzactiona
// cu bani reali, dar NUMAI dupa ce accepta explicit riscul. Dovada (versiune, ora, IP) sta intr-o tabela
// proprie, nu in jurnalul de audit (acela se sterge dupa 90 de zile). Contul de admin nu e intrebat.
const fs = require('fs'); const os = require('os'); const path = require('path');

let db, risk;
beforeAll(() => {
    process.env.ZEUS_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zeus-liverisk-')), 'test.db');
    db = require('../../server/services/database');
    risk = require('../../server/services/liveRisk');
    db.createUser('boss@zeus.test', 'x', 'admin', true);
    db.createUser('friend@zeus.test', 'x', 'user', true);
});
const uid = (e) => db.findUserByEmail(e).id;

test('versiunea curenta e aceeasi cu cea a termenilor de la inscriere', () => {
    const login = fs.readFileSync(path.join(__dirname, '../../public/login.html'), 'utf8');
    const app = fs.readFileSync(path.join(__dirname, '../../client/src/components/auth/LoginPage.tsx'), 'utf8');
    expect(login).toContain(`const TERMS_VERSION = '${risk.VERSION}'`);
    expect(app).toContain(`const TERMS_VERSION = '${risk.VERSION}'`);
});

test('fara acceptare: refuzat, cu versiunea de acceptat', () => {
    const r = risk.check(uid('friend@zeus.test'), undefined, '203.0.113.5', 'binance');
    expect(r).toMatchObject({ ok: false, version: risk.VERSION });
    expect(risk.check(uid('friend@zeus.test'), 'alta-versiune', '203.0.113.5', 'binance').ok).toBe(false);
});

test('acceptarea versiunii curente trece si ramane dovada; a doua oara nu mai intreaba', () => {
    const id = uid('friend@zeus.test');
    expect(risk.check(id, risk.VERSION, '203.0.113.5', 'bybit').ok).toBe(true);
    const row = db.db.prepare('SELECT * FROM live_risk_acceptances WHERE user_id = ?').get(id);
    expect(row).toMatchObject({ version: risk.VERSION, ip: '203.0.113.5', exchange: 'bybit' });
    expect(row.accepted_at).toBeGreaterThan(0);
    expect(risk.check(id, undefined, '198.51.100.1', 'bybit').ok).toBe(true);
});

test('adminul (operatorul) nu e intrebat', () => {
    expect(risk.check(uid('boss@zeus.test'), undefined, '1.1.1.1', 'binance').ok).toBe(true);
});

test('daca dovada nu poate fi scrisa sau citita, refuza (nu lasa bani reali fara ea)', () => {
    const real = db.liveRiskRecord;
    db.liveRiskRecord = () => { throw new Error('disk'); };
    try {
        db.createUser('other@zeus.test', 'x', 'user', true);
        expect(risk.check(uid('other@zeus.test'), risk.VERSION, '1.1.1.1', 'binance').ok).toBe(false);
    } finally { db.liveRiskRecord = real; }
});

test('ruta de chei cere acceptarea doar pentru cheile REALE, dupa 2FA si conflict, inainte de bursa', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../server/routes/exchange.js'), 'utf8');
    const iGuard = src.indexOf("require('../services/exchangeKeyGuard').check(");
    const iEnv = src.indexOf("code: 'ENV_CONFLICT'");
    const iRisk = src.indexOf("require('../services/liveRisk').check(");
    const iTest = src.indexOf('balanceInfo = await _testKeys(');
    expect(iRisk).toBeGreaterThan(iGuard);
    expect(iRisk).toBeGreaterThan(iEnv);
    expect(iRisk).toBeLessThan(iTest);
    expect(src).toMatch(/if \(safeMode === 'live'\) \{\s*\n\s*const _lr = require\('\.\.\/services\/liveRisk'\)\.check\(/);
    expect(src).toContain("code: 'LIVE_RISK_REQUIRED'");
});
