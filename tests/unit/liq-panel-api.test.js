'use strict';
// tests/unit/liq-panel-api.test.js
//
// [LIQ-PANEL 2026-10-25] Panoul cerut de operator are trei vederi, iar doua
// dintre ele au nevoie de altceva decat scara pe niveluri:
//
//   HEATMAP — timp x pret, intensitatea = dolari lichidati. Aici e diferenta
//             fata de Coinglass: ei deseneaza unde CRED ca vor fi lichidarile
//             (model cu levier presupus), noi desenam unde CHIAR s-a rupt.
//   BANDA DE ONESTITATE — ce burse sunt vii, de cand avem istoric, cate
//             evenimente. Fara ea, o scara goala arata identic cu una stricata,
//             confuzie platita deja azi.
//
// Totul masurat, nimic modelat.

const fs = require('fs');
const os = require('os');
const path = require('path');

let api, db, store;
const DAY = 86400000;

beforeAll(() => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zeus-liqpanel-'));
    process.env.ZEUS_DB_PATH = path.join(tmp, 'test.db');
    api = require('../../server/services/database');
    db = api.db;
    store = require('../../server/services/liqStore');
});
afterEach(() => { try { db.exec('DELETE FROM liq_events;'); } catch (_) {} try { require('../../server/services/liqStore')._memoClear(); } catch (_) {} }); // [b497] tabela golita pe sub depozit → si cache-ul

function ev(over = {}) {
    return Object.assign({ exchange: 'gate', symbol: 'BTCUSDT', side: 'SELL',
        p: 80000, q: 0.5, vol: 40000, time: Date.now() }, over);
}

describe('HEATMAP — timp x pret, din evenimente reale', () => {

    test('fara date, grila e goala dar onesta', () => {
        const h = store.heatmap({ symbol: 'BTCUSDT', ref: 80000, days: 90 });
        expect(h.cells).toEqual([]);
        expect(h.events).toBe(0);
        expect(h.maxUsd).toBe(0);
    });

    test('o lichidare produce exact o celula, pe coloana ei de timp', () => {
        store.record(ev({ p: 82000, vol: 1000, time: Date.now() - DAY }));
        const h = store.heatmap({ symbol: 'BTCUSDT', ref: 80000, days: 90, cols: 90 });
        expect(h.cells).toHaveLength(1);
        expect(h.cells[0].pct).toBe(2.5);
        expect(h.cells[0].longUsd).toBeCloseTo(1000, 2);
        expect(h.cells[0].t).toBeGreaterThanOrEqual(0);
        expect(h.cells[0].t).toBeLessThan(90);
    });

    test('doua lichidari in acelasi loc si acelasi interval se ADUNA', () => {
        const t = Date.now() - DAY;
        store.record(ev({ p: 82000, vol: 1000, time: t }));
        store.record(ev({ p: 82000, vol: 500, time: t + 60000 }));
        const h = store.heatmap({ symbol: 'BTCUSDT', ref: 80000, days: 90, cols: 90 });
        expect(h.cells).toHaveLength(1);
        expect(h.cells[0].longUsd).toBeCloseTo(1500, 2);
        expect(h.cells[0].n).toBe(2);
    });

    test('long si short stau SEPARAT in aceeasi celula — nu se amesteca intr-un total', () => {
        const t = Date.now() - DAY;
        store.record(ev({ p: 82000, vol: 1000, side: 'SELL', time: t }));
        store.record(ev({ p: 82000, vol: 400, side: 'BUY', time: t }));
        const c = store.heatmap({ symbol: 'BTCUSDT', ref: 80000, days: 90, cols: 90 }).cells[0];
        expect(c.longUsd).toBeCloseTo(1000, 2);
        expect(c.shortUsd).toBeCloseTo(400, 2);
    });

    test('maxUsd e cel mai INCINS cos — randorul are nevoie de scara', () => {
        const t = Date.now() - DAY;
        store.record(ev({ p: 82000, vol: 1000, time: t }));
        store.record(ev({ p: 78000, vol: 9000, time: t }));
        expect(store.heatmap({ symbol: 'BTCUSDT', ref: 80000, days: 90, cols: 90 }).maxUsd).toBeCloseTo(9000, 2);
    });

    test('coloanele sunt marginite — nu putem cere un milion de coloane', () => {
        store.record(ev({ p: 82000 }));
        for (const c of [0, -5, 99999, NaN, null, 'abc']) {
            const h = store.heatmap({ symbol: 'BTCUSDT', ref: 80000, days: 90, cols: c });
            expect(h.cols).toBeGreaterThan(0);
            expect(h.cols).toBeLessThanOrEqual(240);
        }
    });

    test('AXA DE TIMP se intinde pe DATELE care exista, nu pe fereastra ceruta', () => {
        // Masurat pe viu: cu 1,3 ore de istoric intr-o fereastra de 90 de zile,
        // TOATE cele 5 celule cadeau in coloana 89 din 90. Heatmap-ul era 89/90
        // gol, cu o dunga subtire la margine — practic ilizibil.
        //
        // Aceeasi clasa ca scara: axa trebuie sa acopere ce EXISTA, nu ce s-a
        // cerut. Altfel panoul arata gol si pare stricat, cand de fapt are date.
        const t0 = Date.now() - 2 * 3600000;
        store.record(ev({ p: 82000, time: t0 }));
        store.record(ev({ p: 81000, time: t0 + 3600000 }));
        store.record(ev({ p: 80500, time: Date.now() - 60000 }));
        const h = store.heatmap({ symbol: 'BTCUSDT', ref: 80000, days: 90, cols: 30 });
        const cols = [...new Set(h.cells.map(c => c.t))].sort((a, b) => a - b);
        expect(cols.length).toBeGreaterThan(1);          // NU toate in aceeasi coloana
        expect(Math.min(...cols)).toBeLessThan(5);       // prima celula e la inceput
        expect(Math.max(...cols)).toBeGreaterThan(20);   // ultima aproape de capat
    });

    test('raporteaza fereastra REALA desenata, ca sa nu para alta', () => {
        const t0 = Date.now() - 2 * 3600000;
        store.record(ev({ p: 82000, time: t0 }));
        const h = store.heatmap({ symbol: 'BTCUSDT', ref: 80000, days: 90, cols: 30 });
        // tMin e cel mai vechi rand CHIAR existent, nu acum-minus-90-zile
        expect(h.tMin).toBeGreaterThan(Date.now() - 3 * 3600000);
        expect(h.tMin).toBeLessThanOrEqual(t0);
    });

    test('fara date, fereastra ramane cea ceruta — nu se inventeaza una', () => {
        const h = store.heatmap({ symbol: 'BTCUSDT', ref: 80000, days: 90, cols: 30 });
        expect(h.cells).toEqual([]);
        expect(h.tMin).toBeLessThan(Date.now() - 80 * 86400000);
    });

    test('un ref absurd nu arunca', () => {
        store.record(ev());
        for (const ref of [0, -1, NaN, null, undefined]) {
            expect(() => store.heatmap({ symbol: 'BTCUSDT', ref, days: 90 })).not.toThrow();
        }
    });
});

describe('TOP SIMBOLURI — ca harta sa nu fie niciodata misterios goala', () => {
    // Operatorul: „vreau liquidation map sa se vada". Panoul urmeaza simbolul
    // activ, iar daca pe ALA nu s-a lichidat nimeni, scara e goala — corect,
    // dar inutil. Banda asta arata unde CHIAR sunt date, ca sa poata sari
    // acolo dintr-o atingere.

    test('intoarce simbolurile cu cele mai multe lichidari', () => {
        for (let i = 0; i < 5; i++) store.record(ev({ symbol: 'BTCUSDT', vol: 100 }));
        for (let i = 0; i < 2; i++) store.record(ev({ symbol: 'ETHUSDT', vol: 100 }));
        store.record(ev({ symbol: 'SOLUSDT', vol: 100 }));
        const top = store.symbols({ days: 90, limit: 10 });
        expect(top[0].symbol).toBe('BTCUSDT');
        expect(top[0].n).toBe(5);
        expect(top.map(t => t.symbol)).toEqual(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
    });

    test('limita e respectata SI marginita — nu cerem o mie de simboluri', () => {
        for (let i = 0; i < 12; i++) store.record(ev({ symbol: 'S' + i + 'USDT' }));
        expect(store.symbols({ days: 90, limit: 3 })).toHaveLength(3);
        expect(store.symbols({ days: 90, limit: 9999 }).length).toBeLessThanOrEqual(50);
    });

    test('fara date, lista e goala — nu null', () => {
        expect(store.symbols({ days: 90 })).toEqual([]);
    });

    test('nu arunca pe parametri absurzi', () => {
        store.record(ev());
        for (const l of [0, -1, NaN, null, 'x']) {
            expect(() => store.symbols({ days: 90, limit: l })).not.toThrow();
        }
    });
});

describe('BANDA DE ONESTITATE — ce stim si de cand', () => {

    test('raporteaza pe BURSA, ca sa se vada cine lipseste', () => {
        store.record(ev({ exchange: 'gate', vol: 100 }));
        store.record(ev({ exchange: 'gate', vol: 200 }));
        store.record(ev({ exchange: 'okx', vol: 50 }));
        const st = store.stats({ symbol: 'BTCUSDT', days: 90 });
        const byEx = Object.fromEntries(st.exchanges.map(e => [e.exchange, e]));
        expect(byEx.gate.n).toBe(2);
        expect(byEx.gate.usd).toBeCloseTo(300, 2);
        expect(byEx.okx.n).toBe(1);
        expect(byEx.binance).toBeUndefined();   // Binance chiar nu livreaza
    });

    test('spune DE CAND are istoric — altfel „gol" si „stricat" arata la fel', () => {
        const t = Date.now() - 3 * DAY;
        store.record(ev({ time: t }));
        store.record(ev({ time: Date.now() }));
        const st = store.stats({ symbol: 'BTCUSDT', days: 90 });
        expect(st.since).toBe(t);
        expect(st.events).toBe(2);
        expect(st.totalUsd).toBeCloseTo(80000, 2);
    });

    test('fara date spune zero, nu null — randorul nu trebuie sa ghiceasca', () => {
        const st = store.stats({ symbol: 'BTCUSDT', days: 90 });
        expect(st.events).toBe(0);
        expect(st.since).toBe(0);
        expect(st.totalUsd).toBe(0);
        expect(st.exchanges).toEqual([]);
    });

    test('nu amesteca simbolurile', () => {
        store.record(ev({ symbol: 'ETHUSDT' }));
        expect(store.stats({ symbol: 'BTCUSDT', days: 90 }).events).toBe(0);
    });
});
