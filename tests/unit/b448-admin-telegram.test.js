'use strict';
// [2026-11-29] b448, cerut de operator: adminul nu se mai vede in aplicatia principala („daca cineva sparge
// contul sa nu vada"), Telegram ramane doar cu ce trebuie (peste 500 de mesaje „Pending" pe zi), iar o
// cerere noua de cont ajunge pe Telegram (cifra rosie disparuse odata cu mutarea adminului pe subdomeniu).
const express = require('express');
const request = require('supertest');
const { createAdminHostGate, isAdminPanelHost } = require('../../server/middleware/adminHostGate');

describe('poarta de admin', () => {
    const app = () => {
        const a = express();
        a.use(createAdminHostGate(() => 'admin.zeus-terminal.com'));
        const ok = (_q, r) => r.json({ ok: true });
        a.get('/auth/admin/users', ok);
        a.get('/api/support/inbox', ok); a.get('/api/support/thread', ok); a.get('/api/support/thread/:id', ok);
        a.post('/api/support/reply/:id', ok); a.get('/api/support/unread', ok); a.post('/api/support/send', ok);
        return a;
    };
    const main = (a, m, u) => request(a)[m](u).set('Host', 'zeus-terminal.com').then((r) => r.status);

    test('literele mari nu ocolesc poarta (Express le potriveste la fel)', async () => {
        const a = app();
        expect(await main(a, 'get', '/auth/ADMIN/users')).toBe(404);
        expect(await main(a, 'get', '/Auth/Admin/Users')).toBe(404);
        expect(await main(a, 'get', '/API/support/INBOX')).toBe(404);
    });
    test('casuta de suport a adminului raspunde doar pe subdomeniu', async () => {
        const a = app();
        expect(await main(a, 'get', '/api/support/inbox')).toBe(404);
        expect(await main(a, 'get', '/api/support/inbox/')).toBe(404);
        expect(await main(a, 'get', '/api/support/thread/7')).toBe(404);
        expect(await main(a, 'post', '/api/support/reply/7')).toBe(404);
        expect((await request(a).get('/api/support/inbox').set('Host', 'admin.zeus-terminal.com')).status).toBe(200);
    });
    test('suportul UTILIZATORULUI ramane pe domeniul principal', async () => {
        const a = app();
        expect(await main(a, 'get', '/api/support/thread')).toBe(200);
        expect(await main(a, 'get', '/api/support/unread')).toBe(200);
        expect(await main(a, 'post', '/api/support/send')).toBe(200);
    });
    test('isAdminPanelHost: fara ADMIN_HOST peste tot; cu el doar pe subdomeniu', () => {
        const req = (host) => ({ headers: { host } });
        expect(isAdminPanelHost(req('zeus-terminal.com'), {})).toBe(true);
        const env = { ADMIN_HOST: 'admin.zeus-terminal.com' };
        expect(isAdminPanelHost(req('zeus-terminal.com'), env)).toBe(false);
        expect(isAdminPanelHost(req('Admin.Zeus-Terminal.com:443'), env)).toBe(true);
    });
});

describe('mesajele catre admin', () => {
    let sent, notify;
    beforeEach(() => {
        jest.resetModules(); sent = [];
        jest.doMock('../../server/services/database', () => ({ getAdminUserIds: () => [1] }));
        jest.doMock('../../server/services/telegram', () => ({ sendToUser: (uid, text) => { sent.push([uid, text]); return Promise.resolve(true); } }));
        notify = require('../../server/services/adminNotify');
    });
    test('cerere noua de cont: email mascat si unde se aproba', () => {
        notify.newAccountRequest('cineva@example.com', 0);
        expect(sent).toHaveLength(1);
        expect(sent[0][0]).toBe(1);
        expect(sent[0][1]).toMatch(/c\*\*\*@example\.com/);
        expect(sent[0][1]).not.toMatch(/cineva/);
        expect(sent[0][1]).toMatch(/admin panel/i);
    });
    test('val de boti: cel mult 5 pe ora, apoi reincepe', () => {
        for (let i = 0; i < 20; i++) notify.newAccountRequest(`b${i}@example.com`, 1000 + i);
        expect(sent).toHaveLength(5);
        notify.newAccountRequest('dupa@example.com', 1000 + 3600_001);
        expect(sent).toHaveLength(6);
    });
    test('mesaj de suport: fara textul mesajului; unul la 10 minute pe utilizator', () => {
        notify.supportMessage(7, 0); notify.supportMessage(7, 60_000); notify.supportMessage(8, 60_000);
        notify.supportMessage(7, 600_001);
        expect(sent.map((s) => s[1].match(/#(\d+)/)[1])).toEqual(['7', '8', '7']);
    });
    test('adminul care isi scrie singur nu primeste mesaj; o cadere nu arunca', () => {
        notify.supportMessage(1, 0);
        expect(sent).toHaveLength(0);
        jest.resetModules();
        jest.doMock('../../server/services/database', () => ({ getAdminUserIds: () => { throw new Error('db'); } }));
        expect(() => require('../../server/services/adminNotify').newAccountRequest('a@b.com', 0)).not.toThrow();
    });
});

describe('Telegram fara zgomot', () => {
    test('intrarile in asteptare (pending) nu mai trimit nimic: creare, umplere, expirare', () => {
        jest.resetModules();
        const sendToUser = jest.fn();
        jest.doMock('../../server/services/telegram', () => ({ sendToUser }));
        const src = require('fs').readFileSync(require('path').join(__dirname, '../../server/services/serverPendingEntry.js'), 'utf8');
        expect(src).not.toMatch(/telegram/i);
    });
    test('pornirea serverului merge doar la admin; oprirea nu mai trimite nimic', async () => {
        jest.resetModules();
        jest.dontMock('../../server/services/telegram');
        const chats = [];
        jest.doMock('https', () => ({
            request: (_o, cb) => ({
                on() {}, destroy() {}, end() { const h = {}; cb({ statusCode: 200, on: (e, f) => { h[e] = f; } }); h.end(); },
                write(p) { chats.push(JSON.parse(p).chat_id); },
            }),
        }));
        jest.doMock('../../server/services/database', () => ({
            getAdminUserIds: () => [1],
            getUserTelegram: (uid) => ({ telegram_bot_token_enc: 't', telegram_chat_id: 'chat-' + uid }),
            getAllTelegramUsers: () => [1, 2].map((u) => ({ user_id: u, telegram_bot_token_enc: 't', telegram_chat_id: 'chat-' + u })),
        }));
        jest.doMock('../../server/services/encryption', () => ({ decrypt: () => 'token' }));
        const telegram = require('../../server/services/telegram');
        await telegram.alertServerStart();
        expect(chats).toEqual(['chat-1']);
        await telegram.alertServerStop('SIGINT');
        expect(chats).toEqual(['chat-1']);
    });
});
