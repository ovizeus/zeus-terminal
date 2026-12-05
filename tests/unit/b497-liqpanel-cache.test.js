'use strict';
// [b497] Panoul LIQ MAP facea la fiecare deschidere 4 interogari SINCRONE pe 90 de zile de lichidari
// (range ×2 ~1 s fiecare, stats ~0,4 s, top ~2,4 s) → ~4 s in care TOT serverul statea (klines, ticker, WS).
// De aici „se incarca greu" la deschiderea / revenirea aplicatiei. Acum randurile se impart intre map si
// heatmap si se tin 60 s; lista „top" 10 min; stats 60 s.
const path = require('path');
const calls = { range: 0, top: 0, stats: 0 };
jest.mock(path.resolve(__dirname, '../../server/services/database'), () => ({
    db: { prepare: (sql) => ({
        all: () => {
            if (/GROUP BY symbol/.test(sql)) calls.top++;
            else if (/GROUP BY exchange/.test(sql)) calls.stats++;
            else if (/WHERE symbol = \? AND ts >= \?/.test(sql)) calls.range++;
            return [];
        },
        run: () => ({}),
    }) },
}));

describe('[b497] liq-panel queries are shared and cached', () => {
    let s, now;
    beforeEach(() => {
        jest.resetModules();
        calls.range = calls.top = calls.stats = 0;
        now = 1_800_000_000_000;
        jest.spyOn(Date, 'now').mockImplementation(() => now);
        s = require(path.resolve(__dirname, '../../server/services/liqStore'));
    });
    afterEach(() => jest.restoreAllMocks());

    test('one panel open = one range query (map + heatmap share rows)', () => {
        s.map({ symbol: 'BTCUSDT', ref: 90000, days: 90 });
        s.heatmap({ symbol: 'BTCUSDT', ref: 90000, days: 90, cols: 90 });
        expect(calls.range).toBe(1);
    });

    test('a second open within 60 s hits nothing; after 60 s it refreshes', () => {
        const open = () => { s.map({ symbol: 'BTCUSDT', ref: 90000, days: 90 }); s.heatmap({ symbol: 'BTCUSDT', ref: 90000, days: 90, cols: 90 }); s.stats({ symbol: 'BTCUSDT', days: 90 }); s.symbols({ days: 90, limit: 12 }); };
        open(); open();
        expect(calls).toEqual({ range: 1, top: 1, stats: 1 });
        now += 61_000; open();
        expect(calls).toEqual({ range: 2, top: 1, stats: 2 });
        now += 10 * 60_000; open();
        expect(calls.top).toBe(2);
    });

    test('different symbol or window is a different entry', () => {
        s.map({ symbol: 'BTCUSDT', ref: 90000, days: 90 });
        s.map({ symbol: 'ETHUSDT', ref: 3000, days: 90 });
        s.map({ symbol: 'BTCUSDT', ref: 90000, days: 30 });
        expect(calls.range).toBe(3);
    });
});
