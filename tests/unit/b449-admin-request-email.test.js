'use strict';
// [2026-11-29] b449, cerut de operator: la o cerere noua de cont vine si EMAIL la admin, cu detalii.
const accountEmails = require('../../server/services/accountEmails');

const APP_UA = 'Mozilla/5.0 (Linux; Android 13; RMX3195 Build/SP1A.210812.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/157.0.8103.50 Mobile Safari/537.36';

describe('emailul catre admin', () => {
    const mail = (data) => accountEmails.adminNewRequestEmail('admin@zeus.test', data);
    const data = { email: 'persoana@example.org', at: Date.UTC(2026, 10, 29, 4, 59), ip: '203.0.113.7', country: 'ID', ua: APP_UA };

    test('detaliile: adresa intreaga, ora UTC, tara cu nume, IP, dispozitiv si ca vine din aplicatie', () => {
        const m = mail(data);
        for (const part of ['persoana@example.org', '2026-11-29 04:59 UTC', 'Indonesia', '203.0.113.7', 'Android 13', 'RMX3195', 'Zeus Android app']) {
            expect(m.text).toContain(part);
        }
        expect(m.subject).toMatch(/new account request/i);
        expect(m.text).not.toMatch(/admin\.zeus-terminal\.com/);
    });
    test('fara tara / Tor / dispozitiv necunoscut', () => {
        expect(mail({ ...data, country: undefined }).text).toMatch(/Country: unknown/);
        expect(mail({ ...data, country: 'XX' }).text).toMatch(/Country: unknown/);
        expect(mail({ ...data, country: 'T1' }).text).toMatch(/Country: Tor/);
        expect(mail({ ...data, ua: '' }).text).toMatch(/Device: Unknown device/);
    });
    test('ce trimite strainul nu intra ca HTML si nu adauga randuri', () => {
        const m = mail({ ...data, ua: 'X (Linux; Android 13; <img src=x>\nSubject: hack)', ip: '1.2.3.4\nBcc: x@y.z', country: '<b>' });
        expect(m.html).not.toContain('<img');
        expect(m.text).not.toMatch(/\nBcc:|\nSubject:/);
        expect(m.text).toMatch(/Country: unknown/);
    });
});

describe('trimiterea', () => {
    let mails, tg, notify;
    beforeEach(() => {
        jest.resetModules(); mails = []; tg = [];
        jest.doMock('../../server/services/database', () => ({ getAdminUserIds: () => [1], findUserById: () => ({ id: 1, email: 'boss@zeus.test' }) }));
        jest.doMock('../../server/services/telegram', () => ({ sendToUser: (u, t) => { tg.push(t); return Promise.resolve(true); } }));
        jest.doMock('../../server/services/accountEmails', () => ({ sendAccountEmail: async (kind, to, opts) => { mails.push([kind, to, opts.data]); return true; } }));
        notify = require('../../server/services/adminNotify');
    });
    test('emailul pleaca la adresa adminului, cu datele cererii', () => {
        notify.newAccountRequest('persoana@example.org', 0, { ip: '203.0.113.7', ua: APP_UA, country: 'ID' });
        expect(mails).toEqual([['admin_new_request', 'boss@zeus.test', { email: 'persoana@example.org', at: 0, ip: '203.0.113.7', ua: APP_UA, country: 'ID' }]]);
        expect(tg).toHaveLength(1);
    });
    test('acelasi plafon de 5 pe ora si la email', () => {
        for (let i = 0; i < 12; i++) notify.newAccountRequest(`b${i}@example.org`, i, {});
        expect(mails).toHaveLength(5);
    });
});
