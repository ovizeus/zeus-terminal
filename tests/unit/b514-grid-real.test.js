'use strict';
// [b514] ZEUS GRID pe bursa (TESTNET / LIVE) — testat pe o bursa FALSA in memorie:
// ordine LIMIT, pozitie One-way, umpleri cand pretul trece de nivel, ordine STOP pe bursa
// (closePosition), anulari. Nicio cerere nu iese din proces.

const { db } = require('../../server/services/database');
const gridBot = require('../../server/services/grid/gridBot');
const gridReal = require('../../server/services/grid/gridReal');
const proxy = require('../../server/routes/marketProxy');
const MF = require('../../server/migrationFlags');

const UID = 951401;
const MIN = 60000;

function fakeExchange(opts = {}) {
    const ex = {
        mode: opts.mode || 'testnet',
        exchange: opts.exchange || 'binance',
        connected: opts.connected !== false,
        price: opts.price || 100,
        amt: opts.amt || 0,
        entry: 0,
        avail: opts.avail != null ? opts.avail : 10000,
        filters: opts.filters || { tick: 0.01, step: 0.001, minNotional: 5 },
        orders: new Map(), // orderId → {orderId, clientOrderId, side, price, qty, reduceOnly, status, avgPrice, updateTime}
        algos: new Map(),  // algoId → {side, type, price, cid, status}
        extraOpen: opts.extraOpen || [],
        nextId: 1,
        calls: [],
        t: 1,
        leverage: null,
    };
    function _fillOrder(o, px) {
        o.status = 'FILLED'; o.avgPrice = String(px); o.updateTime = ex.t++;
        ex.amt = +(ex.amt + (o.side === 'BUY' ? o.qty : -o.qty)).toFixed(8);
    }
    ex.setPrice = (p) => {
        const up = p > ex.price;
        ex.price = p;
        const crossed = [...ex.orders.values()]
            .filter((o) => o.status === 'NEW' && (o.side === 'BUY' ? p <= o.price : p >= o.price))
            .sort((a, b) => (up ? a.price - b.price : b.price - a.price));
        for (const o of crossed) {
            if (o.reduceOnly && (o.side === 'SELL' ? ex.amt <= 0 : ex.amt >= 0)) { o.status = 'EXPIRED'; continue; }
            _fillOrder(o, o.price);
        }
        for (const a of ex.algos.values()) {
            if (a.status !== 'NEW') continue;
            const hit = a.trigFalling ? p <= a.price : p >= a.price;
            if (!hit) continue;
            const closes = a.side === 'SELL' ? ex.amt > 0 : ex.amt < 0;
            a.status = 'TRIGGERED';
            if (closes) ex.amt = 0;
        }
    };
    ex.adapter = {
        credsFor: () => (ex.connected ? { exchange: ex.exchange, mode: ex.mode, apiKey: 'k' } : null),
        filters: () => ex.filters,
        balance: async () => ex.avail,
        position: async () => { ex.calls.push('position'); return { amt: ex.amt }; },
        openOrders: async () => {
            ex.calls.push('openOrders');
            return [...ex.orders.values()].filter((o) => o.status === 'NEW').map((o) => ({ orderId: o.orderId, clientOrderId: o.clientOrderId })).concat(ex.extraOpen);
        },
        query: async (c, sym, id) => { const o = ex.orders.get(String(id)); return o ? { status: o.status, avgPrice: o.avgPrice, executedQty: String(o.qty), updateTime: o.updateTime } : null; },
        prepare: async (uid, c, sym, lev) => { ex.leverage = lev; ex.calls.push('prepare'); },
        limit: async (c, o) => {
            if (!/^zg_/.test(o.cid)) throw new Error('bad cid');
            if (o.reduceOnly && (o.side === 'SELL' ? ex.amt <= 0 : ex.amt >= 0)) { const e = new Error('ReduceOnly Order is rejected.'); e.code = -2022; throw e; }
            const id = String(ex.nextId++);
            const ord = { orderId: id, clientOrderId: o.cid, side: o.side, price: +o.price, qty: +o.qty, reduceOnly: !!o.reduceOnly, status: 'NEW' };
            ex.orders.set(id, ord);
            if (ord.side === 'BUY' ? ex.price <= ord.price : ex.price >= ord.price) _fillOrder(ord, ex.price);
            ex.calls.push('limit');
            return { orderId: id };
        },
        market: async (c, o) => {
            if (!/^zg_/.test(o.cid)) throw new Error('bad cid');
            ex.amt = +(ex.amt + (o.side === 'BUY' ? +o.qty : -o.qty)).toFixed(8);
            ex.calls.push('market:' + o.side + ':' + o.qty + (o.reduceOnly ? ':ro' : ''));
            return { avgPrice: ex.price, executedQty: +o.qty };
        },
        trigger: async (c, o) => {
            if (!/^zg_/.test(o.cid)) throw new Error('bad cid');
            if (opts.triggerFails) throw new Error('algo down');
            const id = 'A' + ex.nextId++;
            ex.algos.set(id, { side: o.side, type: o.type, price: +o.price, cid: o.cid, status: 'NEW', trigFalling: +o.price < ex.price });
            ex.calls.push('trigger:' + o.side + ':' + o.type + ':' + o.price);
            return { algoId: id };
        },
        cancelAlgo: async (c, sym, id) => { const a = ex.algos.get(String(id)); if (a && a.status === 'NEW') a.status = 'CANCELED'; ex.calls.push('cancelAlgo'); },
        cancelOrder: async (c, sym, id) => { const o = ex.orders.get(String(id)); if (o && o.status === 'NEW') o.status = 'CANCELED'; ex.calls.push('cancelOrder'); },
        cancelAll: async () => { for (const o of ex.orders.values()) if (o.status === 'NEW') o.status = 'CANCELED'; ex.calls.push('cancelAll'); },
    };
    ex.open = () => [...ex.orders.values()].filter((o) => o.status === 'NEW');
    ex.liveAlgos = () => [...ex.algos.values()].filter((a) => a.status === 'NEW');
    return ex;
}

let spy;
function priceIs(p) {
    spy.mockImplementation(async () => [[Math.floor(Date.now() / MIN) * MIN - MIN, p, p, p, p], [Math.floor(Date.now() / MIN) * MIN, p, p, p, p]]);
}

beforeEach(() => {
    db.prepare('DELETE FROM grid_fills WHERE user_id = ?').run(UID);
    db.prepare('DELETE FROM grid_bots WHERE user_id = ?').run(UID);
    gridBot._resetForTest();
    gridReal._resetForTest();
    spy = jest.spyOn(proxy, 'fetchKlines');
    priceIs(100);
});
afterEach(() => { spy.mockRestore(); gridReal._setLiveForTest(null); });

const LONG = { symbol: 'SOLUSDT', lower: 90, upper: 110, grids: 4, spacing: 'arithmetic', direction: 'long', investment: 400, leverage: 2, stopLoss: 85 };

describe('unde se poate porni', () => {
    test('TESTNET cere o cheie Binance TESTNET conectata', async () => {
        gridReal._setAdapterForTest(fakeExchange({ connected: false }).adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'testnet' });
        expect(r.ok).toBe(false);
        expect(r.error).toMatch(/Connect a Binance TESTNET API key/);
    });
    test('cheie LIVE nu merge pe TESTNET (si invers), Bybit nu merge deloc', async () => {
        gridReal._setAdapterForTest(fakeExchange({ mode: 'live' }).adapter);
        expect((await gridBot.start(UID, { ...LONG, env: 'testnet' })).error).toMatch(/key is LIVE/);
        gridReal._resetForTest(); gridBot._resetForTest();
        gridReal._setAdapterForTest(fakeExchange({ exchange: 'bybit' }).adapter);
        expect((await gridBot.start(UID, { ...LONG, env: 'testnet' })).error).toMatch(/Binance only/);
    });
    test('GRID_LIVE_ENABLED e protejat: nu se aprinde din nicio ruta', () => {
        expect(MF.GRID_LIVE_ENABLED).toBe(false);
        expect(() => MF.set('GRID_LIVE_ENABLED', true)).toThrow(/protected/);
    });
    test('LIVE e oprit pana il aprinde operatorul (GRID_LIVE_ENABLED)', async () => {
        gridReal._setAdapterForTest(fakeExchange({ mode: 'live' }).adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'live' });
        expect(r.ok).toBe(false);
        expect(r.code).toBe('LIVE_OFF');
        expect(gridReal.availability(UID).live.ok).toBe(false);
    });
    test('LIVE aprins: grid long fara stop-loss sub pret e refuzat', async () => {
        gridReal._setLiveForTest(true);
        gridReal._setAdapterForTest(fakeExchange({ mode: 'live' }).adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'live', stopLoss: null });
        expect(r.ok).toBe(false);
        expect(r.error).toMatch(/needs a stop-loss below/);
    });
});

describe('verificari inainte de primul ordin', () => {
    test('pozitie deja deschisa pe moneda → refuz, nimic trimis', async () => {
        const ex = fakeExchange({ amt: 1 });
        gridReal._setAdapterForTest(ex.adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'testnet' });
        expect(r.error).toMatch(/already have a position on SOLUSDT/);
        expect(ex.calls.some((c) => c.startsWith('market') || c === 'limit')).toBe(false);
    });
    test('ordine deschise pe moneda → refuz', async () => {
        gridReal._setAdapterForTest(fakeExchange({ extraOpen: [{ orderId: 99, clientOrderId: 'web_1' }] }).adapter);
        expect((await gridBot.start(UID, { ...LONG, env: 'testnet' })).error).toMatch(/open orders on SOLUSDT/);
    });
    test('prea putin USDT → refuz cu cifrele', async () => {
        gridReal._setAdapterForTest(fakeExchange({ avail: 50 }).adapter);
        expect((await gridBot.start(UID, { ...LONG, env: 'testnet' })).error).toMatch(/Not enough USDT.*50\.00.*400/);
    });
    test('ordin sub minimul Binance → spune cate trepte incap', async () => {
        gridReal._setAdapterForTest(fakeExchange({ filters: { tick: 0.01, step: 0.001, minNotional: 200 } }).adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'testnet' });
        expect(r.error).toMatch(/would be 180.00 USDT .* at least 200.00 USDT per order/);
        expect(r.error).toMatch(/at most 3 grids/);
    });
});

describe('pornire, umpleri, oprire', () => {
    test('long: cumpara la piata partea de deasupra, pune STOP pe bursa si ordine zg_ pe fiecare treapta', async () => {
        const ex = fakeExchange();
        gridReal._setAdapterForTest(ex.adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'testnet' });
        expect(r.ok).toBe(true);
        // treptele 90-95-100-105-110, pret 100: grilele 100-105 si 105-110 se deschid la start
        expect(ex.calls).toContain('prepare');
        expect(ex.leverage).toBe(2);
        expect(ex.calls.find((c) => c.startsWith('market'))).toMatch(/^market:BUY:4(\.0+)?$/);
        expect(ex.amt).toBeCloseTo(2 * ((400 * 2) / (4 * 100)), 6); // 2 grile × 2 SOL
        expect(ex.calls).toContain('trigger:SELL:STOP_MARKET:85');
        const open = ex.open();
        expect(open.length).toBe(4);
        expect(open.filter((o) => o.side === 'SELL' && o.reduceOnly).map((o) => o.price).sort()).toEqual([105, 110]);
        expect(open.filter((o) => o.side === 'BUY' && !o.reduceOnly).map((o) => o.price).sort()).toEqual([90, 95]);
        expect(gridReal.ownsSymbol(UID, 'SOLUSDT')).toBe(true);
    });

    test('pretul coboara sub 95: umplerea e vazuta si se pune vanzarea de deasupra (reduceOnly)', async () => {
        const ex = fakeExchange();
        gridReal._setAdapterForTest(ex.adapter);
        await gridBot.start(UID, { ...LONG, env: 'testnet' });
        ex.setPrice(94);
        await gridReal.tick();
        const sells = ex.open().filter((o) => o.side === 'SELL').map((o) => o.price).sort((a, b) => a - b);
        expect(sells).toEqual([100, 105, 110]);
        const f = db.prepare("SELECT * FROM grid_fills WHERE user_id = ? AND kind = 'fill'").all(UID);
        expect(f.map((x) => [x.action, x.price])).toContainEqual(['buy', 95]);
        // si inapoi peste 100: ciclu inchis cu profit
        ex.setPrice(101);
        await gridReal.tick();
        const bot = gridBot.list(UID).bots[0];
        expect(bot.cycles).toBe(1);
        expect(bot.gridProfit).toBeGreaterThan(0);
        expect(ex.open().filter((o) => o.side === 'BUY').map((o) => o.price).sort()).toEqual([90, 95]);
    });

    test('STOP-ul de pe bursa inchide pozitia → botul se opreste singur si anuleaza ordinele', async () => {
        const ex = fakeExchange();
        gridReal._setAdapterForTest(ex.adapter);
        await gridBot.start(UID, { ...LONG, env: 'testnet' });
        ex.setPrice(91); await gridReal.tick(); // umple 95
        ex.setPrice(84); // umple 90, apoi STOP-ul de la 85 inchide tot
        await gridReal.tick();
        await gridReal.tick(); // a doua confirmare
        const bot = gridBot.list(UID).bots[0];
        expect(bot.status).toBe('stopped');
        expect(bot.stopReason).toBe('closed_on_exchange');
        expect(ex.open().length).toBe(0);
        expect(gridReal.ownsSymbol(UID, 'SOLUSDT')).toBe(false);
    });

    test('Stop & close: anuleaza, inchide la piata reduceOnly, scoate STOP-ul', async () => {
        const ex = fakeExchange();
        gridReal._setAdapterForTest(ex.adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'testnet' });
        const s = await gridBot.stop(UID, r.bot.id, 'close');
        expect(s.ok).toBe(true);
        expect(ex.calls).toContain('cancelAll');
        expect(ex.calls.some((c) => /^market:SELL:.*:ro$/.test(c))).toBe(true);
        expect(ex.amt).toBe(0);
        expect(ex.liveAlgos().length).toBe(0);
        expect(gridReal.ownsSymbol(UID, 'SOLUSDT')).toBe(false);
    });

    test('Stop & keep: ordinele pleaca, pozitia si STOP-ul raman; grid-ul o „tine" pana dispare', async () => {
        const ex = fakeExchange();
        gridReal._setAdapterForTest(ex.adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'testnet' });
        await gridBot.stop(UID, r.bot.id, 'cancel');
        expect(ex.open().length).toBe(0);
        expect(ex.amt).toBeGreaterThan(0);
        expect(ex.liveAlgos().length).toBe(1);
        expect(gridReal.ownsSymbol(UID, 'SOLUSDT')).toBe(true); // reconcilierea AT nu o ia
        ex.amt = 0; // userul o inchide pe Binance
        await gridReal.tick();
        expect(gridReal.ownsSymbol(UID, 'SOLUSDT')).toBe(false);
        expect(ex.liveAlgos().length).toBe(0);
    });

    test('Stop & close fara raspuns la pozitie: nu atinge nimic, botul ramane pornit, cere reincercare', async () => {
        const ex = fakeExchange();
        gridReal._setAdapterForTest(ex.adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'testnet' });
        const realPos = ex.adapter.position;
        ex.adapter.position = async () => { throw new Error('timeout'); };
        const s = await gridBot.stop(UID, r.bot.id, 'close');
        ex.adapter.position = realPos;
        expect(s.ok).toBe(false);
        expect(s.error).toMatch(/try again/i);
        expect(ex.open().length).toBe(4);
        expect(ex.liveAlgos().length).toBe(1);
        expect(gridBot.list(UID).bots[0].status).toBe('running');
    });

    test('STOP-ul nu se poate pune → nimic nu ramane deschis', async () => {
        const ex = fakeExchange({ triggerFails: true });
        gridReal._setAdapterForTest(ex.adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'testnet' });
        expect(r.ok).toBe(false);
        expect(r.error).toMatch(/stop-loss/i);
        expect(ex.amt).toBe(0);
        expect(ex.open().length).toBe(0);
        expect(gridReal.ownsSymbol(UID, 'SOLUSDT')).toBe(false);
    });

    test('kill switch: ordinele se anuleaza, pozitia ramane cu STOP-ul ei', async () => {
        const ex = fakeExchange();
        gridReal._setAdapterForTest(ex.adapter);
        await gridBot.start(UID, { ...LONG, env: 'testnet' });
        gridBot.haltAll(UID, 'kill_switch');
        await gridReal._idle();
        const bot = gridBot.list(UID).bots[0];
        expect(bot.status).toBe('stopped');
        expect(bot.stopReason).toBe('kill_switch');
        expect(ex.open().length).toBe(0);
        expect(ex.liveAlgos().length).toBe(1);
    });

    test('ordin pus dar nesalvat (cadere de server): e recunoscut dupa cid, nu se pune a doua oara', async () => {
        const ex = fakeExchange();
        gridReal._setAdapterForTest(ex.adapter);
        const r = await gridBot.start(UID, { ...LONG, env: 'testnet' });
        // „uitam" un ordin din stare, ca dupa o cadere intre trimitere si salvare
        const row = db.prepare('SELECT state_json FROM grid_bots WHERE id = ?').get(r.bot.id);
        const st = JSON.parse(row.state_json);
        const lostGrid = Object.keys(st.exch.orders)[0];
        delete st.exch.orders[lostGrid];
        db.prepare('UPDATE grid_bots SET state_json = ? WHERE id = ?').run(JSON.stringify(st), r.bot.id);
        await gridReal.tick();
        expect(ex.open().length).toBe(4); // nu 5
        const after = JSON.parse(db.prepare('SELECT state_json FROM grid_bots WHERE id = ?').get(r.bot.id).state_json);
        expect(Object.keys(after.exch.orders).length).toBe(4);
    });

    test('botii DEMO nu „detin" nimic pe bursa', async () => {
        await gridBot.start(UID, { ...LONG, env: 'demo' });
        expect(gridReal.ownsSymbol(UID, 'SOLUSDT')).toBe(false);
    });
});

describe('nimeni nu-i ia pozitia grid-ului', () => {
    test('serverAT nu adopta ca „external" o pozitie a grid-ului', async () => {
        gridReal._setAdapterForTest(fakeExchange().adapter);
        await gridBot.start(UID, { ...LONG, env: 'testnet' });
        const serverAT = require('../../server/services/serverAT');
        const r = serverAT._syncExternalPosition({ userId: UID, symbol: 'SOLUSDT', side: 'LONG', entryPrice: 100, qty: 4 });
        expect(r.ok).toBe(false);
        expect(r.reason).toBe('zeus_grid');
    });
    test('driftChecker nu numara pozitia grid-ului ca „exchange-only"', async () => {
        gridReal._setAdapterForTest(fakeExchange().adapter);
        await gridBot.start(UID, { ...LONG, env: 'testnet' });
        const dc = require('../../server/services/driftChecker');
        expect(dc._gridFilter(UID, [{ symbol: 'SOLUSDT', side: 'LONG', qty: 4 }, { symbol: 'XRPUSDT', side: 'LONG', qty: 1 }]).map((p) => p.symbol)).toEqual(['XRPUSDT']);
    });
});

describe('Manual Trade pe moneda grid-ului (TESTNET/LIVE)', () => {
    test('ruta /order/place refuza cu 423 si mesaj lizibil', async () => {
        const ex = fakeExchange();
        gridReal._setAdapterForTest(ex.adapter);
        await gridBot.start(UID, { ...LONG, env: 'testnet' });
        const router = require('../../server/routes/trading');
        const layer = router.stack.find((l) => l.route && l.route.path === '/order/place' && l.route.methods.post);
        const handler = layer.route.stack[layer.route.stack.length - 1].handle;
        const out = {};
        const res = { status(c) { out.code = c; return this; }, json(j) { out.body = j; return this; } };
        await handler({ user: { id: UID }, body: { symbol: 'SOLUSDT', side: 'BUY', mode: 'live', type: 'MARKET', quantity: 1 }, ip: '127.0.0.1' }, res);
        expect(out.code).toBe(423);
        expect(out.body.code).toBe('GRID_SYMBOL');
        expect(out.body.error).toMatch(/Manual orders on SOLUSDT are locked/);
    });
});
