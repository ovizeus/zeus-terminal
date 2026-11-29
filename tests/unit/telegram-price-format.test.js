'use strict';
// [2026-11-29] Mesajele de pe Telegram aratau „$1 → $1" (XRP) si „SL: $0 | TP: $0" (DOGE): pretul era
// rotunjit la dolar intreg. Si „DSL\_PL" cu bara vizibila. Doar textul mesajelor; nimic din tranzactii.
const fs = require('fs');
const path = require('path');
const { fmtPrice } = require('../../server/services/fmtPrice');
const read = (p) => fs.readFileSync(path.join(__dirname, '../../server', p), 'utf8');

test('zecimale dupa marimea pretului', () => {
    expect(fmtPrice(58986.25)).toBe('58986.25');
    expect(fmtPrice(547.4)).toBe('547.40');
    expect(fmtPrice(9.137)).toBe('9.1370');
    expect(fmtPrice(0.9203)).toBe('0.92030');
    expect(fmtPrice(0.05572)).toBe('0.05572');
});
test('o valoare lipsa nu arunca (mesajul nu are voie sa strice calea de bani)', () => {
    for (const v of [undefined, null, NaN, 'x']) expect(fmtPrice(v)).toBe('—');
});
test('niciun mesaj catre om nu mai rotunjeste un pret cu toFixed', () => {
    const money = /(?<![A-Za-z])(price|pos\.price|entry\.sl|entry\.tp|avgPrice|newSL|currentSL|fillPrice|emgPrice|tpEmgPrice|curPrice|bpos\.entryPrice|_mark|mark|snap\.price)\.toFixed\(/;
    const bad = [];
    for (const f of ['services/serverAT.js', 'services/recoveryBoot.js', 'services/telegramBot.js']) {
        const lines = read(f).split('\n');
        lines.forEach((l, i) => {
            if (!money.test(l) || /logger\.|_pushLog|_logError|console\./.test(l)) return;
            const ctx = lines.slice(Math.max(0, i - 8), i + 1).join('\n');
            const lastSend = Math.max(ctx.lastIndexOf('sendToUser'), ctx.lastIndexOf('text +='));
            const lastLog = Math.max(ctx.lastIndexOf('logger.'), ctx.lastIndexOf('_logError'));
            if (lastSend > lastLog) bad.push(f + ':' + (i + 1));
        });
    }
    expect(bad).toEqual([]);
});
test('comenzile botului (pozitii, istoric) nu rotunjesc preturi la dolar', () => {
    expect(read('services/telegramBot.js')).not.toMatch(/(d\.price|p\.price|p\.tp|p\.sl|currentSL)( \|\| 0\))?\.toFixed\(/);
});
test('tipul iesirii apare fara liniute de subliniere (DSL_PL → DSL PL)', () => {
    expect(read('services/serverAT.js')).toContain('EXIT — ${String(exitType).replace(/_/g, \' \')}*');
});
