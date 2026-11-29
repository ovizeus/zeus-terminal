'use strict';
// [2026-11-29] Testele trimiteau alerte REALE pe Telegramul operatorului („EXCHANGE CB OPENED" de 6 ori la
// fiecare suita): .env avea botul global, iar testul disjunctorului nu simula telegram. Sub teste nu
// exista nicio cale de iesire: nici Telegram global, nici email.
// Doar DA/NU in asteptari — o cheie nu are voie sa apara in iesirea unui test.
jest.mock('https', () => ({ request: jest.fn(() => ({ on() {}, write() {}, end() {}, destroy() {} })) }));

const config = require('../../server/config');

test('botul global si adresa de email nu exista in teste', () => {
    expect(Boolean(config.telegram.botToken)).toBe(false);
    expect(Boolean(config.telegram.chatId)).toBe(false);
    for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) expect([k, Boolean(process.env[k])]).toEqual([k, false]);
});

test('disjunctorul deschis intr-un test nu trimite nimic in afara', async () => {
    const https = require('https');
    const cb = require('../../server/services/exchangeCircuitBreaker');
    for (let i = 0; i < 6; i++) cb.recordResponse('binance', 503);
    await new Promise((r) => setImmediate(r));
    expect(https.request).not.toHaveBeenCalled();
});
