'use strict';
// [2026-11-29] b450, cerut de operator („cum e profesional"): la inscriere omul primeste un email cu link;
// abia dupa ce confirma, cererea ajunge la admin. Baza de date REALA (temporara), doar emailul e prins.
const fs = require('fs'); const os = require('os'); const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const request = require('supertest');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-email-confirm';
const PW = 'Str0ng-Passw0rd!x';
let app, db, mails, notified;

beforeAll(() => {
    process.env.ZEUS_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zeus-confirm-')), 'test.db');
    process.env.SMTP_HOST = 'smtp.test'; process.env.SMTP_USER = 'u@zeus.test'; process.env.SMTP_PASS = 'x';
    process.env.MAX_USERS = '1000';
    delete process.env.TURNSTILE_SECRET;
    jest.doMock('../../server/services/accountEmails', () => {
        const real = jest.requireActual('../../server/services/accountEmails');
        return { ...real, sendAccountEmail: async (kind, to, opts) => { mails.push({ kind, to, data: (opts && opts.data) || null }); return true; } };
    });
    jest.doMock('../../server/services/adminNotify', () => ({ newAccountRequest: (email, at, details) => { notified.push({ email, details }); }, supportMessage: () => {} }));
    jest.doMock('../../server/services/pwnedPasswords', () => ({ isPwned: async () => false }));
    jest.doMock('nodemailer', () => ({ createTransport: () => ({ sendMail: async () => {} }) }));
    db = require('../../server/services/database');
    db.createUser('first-admin@zeus.test', 'x', 'admin', true);
    app = express(); app.set('trust proxy', 1); app.use(express.json()); app.use(cookieParser());
    app.use('/auth', require('../../server/routes/auth.js'));
});
afterAll(() => { delete process.env.SMTP_HOST; delete process.env.SMTP_USER; delete process.env.SMTP_PASS; });
beforeEach(() => { mails = []; notified = []; });

let n = 0;
const ip = () => `198.51.100.${++n}`;
const reg = (email, from = ip(), pw = PW) => request(app).post('/auth/register').set('X-Forwarded-For', from).set('cf-ipcountry', 'RO')
    .send({ email, password: pw, termsAcceptedAt: new Date().toISOString(), termsVersion: '1' });
const login = (email, pw = PW) => request(app).post('/auth/login').set('X-Forwarded-For', ip()).send({ email, password: pw });
const confirm = (token) => request(app).post('/auth/confirm-email').set('X-Forwarded-For', ip()).send({ token });
const tokenOf = (m) => m.data.link.split('#t=')[1];
const lastConfirm = () => [...mails].reverse().find((m) => m.kind === 'confirm_email');
const flush = () => new Promise((r) => setImmediate(r));

test('conturile de dinainte raman confirmate', () => {
    expect(db.findUserByEmail('first-admin@zeus.test').email_confirmed).toBe(1);
});

test('inscriere: cont neconfirmat, email cu link, adminul NU e anuntat inca', async () => {
    const r = await reg('ana@example.org'); await flush();
    expect(r.body).toMatchObject({ ok: true, pending: true, confirm: true });
    expect(r.body.message).toMatch(/check your email/i);
    expect(db.findUserByEmail('ana@example.org').email_confirmed).toBe(0);
    expect(mails.map((m) => m.kind)).toEqual(['confirm_email']);
    expect(lastConfirm().data.link).toMatch(/^https:\/\/[^#]+\/confirm-email\.html#t=[A-Za-z0-9_-]{40,}$/);
    expect(notified).toHaveLength(0);
});

test('confirmare: abia acum afla adminul (cu datele de la inscriere); linkul merge o singura data', async () => {
    await reg('bogdan@example.org', '198.51.100.200'); await flush();
    const token = tokenOf(lastConfirm()); mails = [];
    const r = await confirm(token); await flush();
    expect(r.status).toBe(200);
    expect(db.findUserByEmail('bogdan@example.org').email_confirmed).toBe(1);
    expect(notified).toEqual([{ email: 'bogdan@example.org', details: expect.objectContaining({ ip: '198.51.100.200', country: 'RO' }) }]);
    expect(mails.map((m) => m.kind)).toEqual(['registered']);
    expect((await confirm(token)).status).toBe(400);
    expect(notified).toHaveLength(1);
    expect((await login('bogdan@example.org')).body.error).toMatch(/awaiting administrator approval/);
});

test('link expirat sau inventat: refuzat', async () => {
    await reg('carmen@example.org'); await flush();
    const token = tokenOf(lastConfirm());
    db.db.prepare('UPDATE email_confirm_tokens SET expires_at = ?').run(Date.now() - 1);
    expect((await confirm(token)).status).toBe(400);
    expect((await confirm('nu-exista')).status).toBe(400);
    expect((await confirm(undefined)).status).toBe(400);
    expect(db.findUserByEmail('carmen@example.org').email_confirmed).toBe(0);
});

test('intrare fara confirmare: mesaj clar + link nou (cel mult 3 pe ora); parola gresita nu trimite nimic', async () => {
    await reg('dan@example.org'); await flush();
    const first = tokenOf(lastConfirm()); mails = [];
    expect((await login('dan@example.org', 'Gresit-parola-123')).status).toBe(401);
    expect(mails).toHaveLength(0);
    const r = await login('dan@example.org'); await flush();
    expect(r.status).toBe(403);
    expect(r.body.error).toMatch(/confirm your email/i);
    expect(lastConfirm().to).toBe('dan@example.org');
    expect((await confirm(first)).status).toBe(400);       // doar cel mai nou link merge
    for (let i = 0; i < 6; i++) await login('dan@example.org');
    await flush();
    expect(mails.filter((m) => m.kind === 'confirm_email')).toHaveLength(3);
});

test('a doua inscriere cu aceeasi adresa: acelasi raspuns, link nou, parola NU se schimba', async () => {
    const a = await reg('elena@example.org'); await flush(); mails = [];
    const hash = db.findUserByEmail('elena@example.org').password_hash;
    const b = await reg('elena@example.org', ip(), 'Alta-Parola-Noua-77'); await flush();
    expect(b.body).toEqual(a.body);
    expect(db.findUserByEmail('elena@example.org').password_hash).toBe(hash);
    expect(mails.map((m) => m.kind)).toEqual(['confirm_email']);
    mails = [];
    const c = await reg('first-admin@zeus.test'); await flush();
    expect(c.body).toEqual(a.body);                         // nu se poate afla daca adresa exista
    expect(mails).toHaveLength(0);
});

test('emailul de confirmare spune limpede ce e si ce faci daca nu ai cerut tu', () => {
    const { confirmEmail } = jest.requireActual('../../server/services/accountEmails');
    const m = confirmEmail('x@y.z', { link: 'https://zeus-terminal.com/confirm-email.html#t=abc' });
    expect(m.subject).toMatch(/confirm your email/i);
    expect(m.text).toContain('https://zeus-terminal.com/confirm-email.html#t=abc');
    expect(m.text).toMatch(/24 hours/);
    expect(m.text).toMatch(/did not (ask|request)/i);
    // [b452] programul de email poate dezactiva butonul (Spam): adresa scrisa se poate copia
    const visible = m.html.replace(/<[^>]+>/g, ' ');
    expect(visible).toContain('https://zeus-terminal.com/confirm-email.html#t=abc');
    expect(visible).toMatch(/button does not work/i);
});

test('pagina de confirmare e publica, confirma doar la apasare si nu tine scripturi in ea', () => {
    const read = (p) => fs.readFileSync(path.join(__dirname, '../../', p), 'utf8');
    expect(read('server/middleware/sessionAuth.js')).toContain("'/confirm-email.html'");
    const html = read('public/confirm-email.html');
    expect(html).toContain('<script src="/js/confirm-email.js"');
    expect(html).not.toMatch(/<script>(?!<)/);
    const js = read('public/js/confirm-email.js');
    expect(js).toMatch(/addEventListener\('click'/);
    expect(js).toContain("'X-Zeus-Request': '1'");
    expect(js).toContain('history.replaceState');
    for (const p of ['public/login.html', 'client/src/components/auth/LoginPage.tsx']) expect(read(p)).toMatch(/data\.confirm/);
});
