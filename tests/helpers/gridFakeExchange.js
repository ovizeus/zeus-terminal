'use strict';
// [b514] Bursa FALSA in memorie pentru Zeus Grid pe TESTNET/LIVE (ordine LIMIT, pozitie One-way,
// umpleri la trecerea pretului, STOP-uri closePosition). Folosita de testele b514 si b515.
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

module.exports = { fakeExchange };
