'use strict';
// [2026-11-29] Brevo punea singur „Dezabonare" pe emailurile de cont; o apasare putea bloca adresa si
// pentru codurile de login. Punem antetul NOSTRU, catre pagina de suport (o vizita, fara efect), pe
// fiecare cale de trimitere. Fara List-Unsubscribe-Post: nicio dezabonare dintr-o singura apasare.
const OURS = '<https://zeus-terminal.com/support.html>';

beforeEach(() => { jest.resetModules(); process.env.SMTP_HOST = 'smtp.test'; process.env.SMTP_USER = 'u@x.test'; process.env.SMTP_PASS = 'p'; delete process.env.APP_PUBLIC_URL; });
afterEach(() => { process.env.SMTP_HOST = ''; process.env.SMTP_USER = ''; process.env.SMTP_PASS = ''; });

const check = (m) => {
    expect(m.headers['List-Unsubscribe']).toBe(OURS);
    expect(Object.keys(m.headers)).not.toContain('List-Unsubscribe-Post');
};

test('emailurile de cont', async () => {
    jest.doMock('../../server/services/database', () => ({ getAntiPhishingByEmail: () => null }));
    const sent = [];
    const mails = require('../../server/services/accountEmails');
    expect(await mails.sendAccountEmail('approved', 'om@example.org', { transport: { sendMail: async (m) => sent.push(m) } })).toBe(true);
    check(sent[0]);
});

test('alertele critice catre admin', async () => {
    const sent = [];
    jest.doMock('nodemailer', () => ({ createTransport: () => ({ sendMail: async (m) => sent.push(m) }) }));
    jest.doMock('../../server/services/database', () => ({ listUsers: () => [{ role: 'admin', email: 'a@zeus.test' }] }));
    expect(await require('../../server/services/mailer').sendCriticalEmail('s', 'b')).toBe(1);
    check(sent[0]);
});

test('codurile de verificare (auth) folosesc acelasi antet', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../server/routes/auth.js'), 'utf8');
    const sends = src.split('\n').filter((l) => l.includes('.sendMail('));
    expect(sends.length).toBeGreaterThan(0);
    for (const l of sends) expect(l).toContain('headers: accountEmails.mailHeaders()');
});
