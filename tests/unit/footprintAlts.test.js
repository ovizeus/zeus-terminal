'use strict';
// [2026-11-29] b450, cerut de operator: ICHNOS si pe alte monede din top (ZEC etc.), nu doar BTC/ETH/SOL/BNB.
const EventEmitter = require('events');
const F = require('../../server/services/footprintCore');

const ALTS = ['XRPUSDT', 'DOGEUSDT', 'ADAUSDT', 'ZECUSDT', 'LINKUSDT', 'AVAXUSDT', 'SUIUSDT', 'LTCUSDT', 'ATOMUSDT', 'NEARUSDT', 'BCHUSDT', 'UNIUSDT'];
// preturi Bybit din ziua livrarii, ca reper pentru pasul de nivel
const PRICE = { BTCUSDT: 58880, ETHUSDT: 1630, SOLUSDT: 70.3, BNBUSDT: 545, XRPUSDT: 0.9228, DOGEUSDT: 0.05599, ADAUSDT: 0.1419, ZECUSDT: 714, LINKUSDT: 9.137, AVAXUSDT: 6.328, SUIUSDT: 0.6466, LTCUSDT: 42.82, ATOMUSDT: 1.138, NEARUSDT: 2.907, BCHUSDT: 205, UNIUSDT: 4.615 };

describe('monedele', () => {
    test('toate cele 16 au pas de nivel, mic fata de pret dar nu zero', () => {
        expect(Object.keys(F.BASE_BIN).sort()).toEqual(Object.keys(PRICE).sort());
        for (const [s, step] of Object.entries(F.BASE_BIN)) {
            const pct = (step / PRICE[s]) * 100;
            expect([s, pct > 0.005 && pct < 0.1]).toEqual([s, true]);
            expect(String(step)).not.toContain('e');      // decimalsOf citeste textul
        }
    });
    test('o tranzactie pe o moneda noua ajunge in footprint, pe nivelul ei', () => {
        const store = new Map();
        for (const s of ALTS) expect(F.addTrade(store, { symbol: s, side: 'BUY', price: PRICE[s], qty: 10, ts: 60000 })).toBe(true);
        const c = store.get('DOGEUSDT').get(60000);
        expect([...c.lv.keys()][0]).toBeCloseTo(0.05598, 5);
    });
});

describe('fluxul pentru monedele in plus', () => {
    let sockets;
    class FakeWS extends EventEmitter {
        constructor(url) { super(); this.url = url; this.sent = []; this.readyState = 1; sockets.push(this); }
        send(s) { this.sent.push(JSON.parse(s)); }
        close() { this.closed = true; this.emit('close'); }
        terminate() { this.close(); }
    }
    FakeWS.OPEN = 1;
    const feed = require('../../server/services/footprintFeed');
    beforeEach(() => { sockets = []; jest.useFakeTimers(); });
    afterEach(() => { feed.stop(); jest.useRealTimers(); });

    test('se aboneaza DOAR la tranzactii, in pachete de cel mult 10', () => {
        feed.start(ALTS, () => {}, { WebSocket: FakeWS });
        sockets[0].emit('open');
        const subs = sockets[0].sent.filter((m) => m.op === 'subscribe');
        expect(subs.every((m) => m.args.length <= 10)).toBe(true);
        expect(subs.flatMap((m) => m.args)).toEqual(ALTS.map((s) => 'publicTrade.' + s));
        expect(sockets[0].url).toMatch(/stream\.bybit\.com\/v5\/public\/linear/);
    });
    test('tranzactiile ajung normalizate; restul mesajelor se ignora; gunoiul nu darama', () => {
        const got = [];
        feed.start(ALTS, (t) => got.push(t), { WebSocket: FakeWS });
        sockets[0].emit('message', Buffer.from(JSON.stringify({ topic: 'publicTrade.ZECUSDT', data: [{ S: 'Sell', p: '714.2', v: '3', T: 1000 }] })));
        sockets[0].emit('message', Buffer.from('{"op":"pong"}'));
        sockets[0].emit('message', Buffer.from('nu e json'));
        expect(got).toEqual([expect.objectContaining({ symbol: 'ZECUSDT', side: 'SELL', price: 714.2, qty: 3, ts: 1000 })]);
    });
    test('se reconecteaza dupa inchidere si dupa tacere; dupa stop nu', () => {
        feed.start(ALTS, () => {}, { WebSocket: FakeWS });
        sockets[0].emit('open');
        sockets[0].emit('close');
        jest.advanceTimersByTime(1100);
        expect(sockets).toHaveLength(2);
        sockets[1].emit('open');
        jest.advanceTimersByTime(100_000);                 // niciun mesaj → il inchide si reia
        expect(sockets[1].closed).toBe(true);
        expect(sockets.length).toBeGreaterThan(2);
        const n = sockets.length;
        feed.stop();
        jest.advanceTimersByTime(300_000);
        expect(sockets).toHaveLength(n);
    });
});
