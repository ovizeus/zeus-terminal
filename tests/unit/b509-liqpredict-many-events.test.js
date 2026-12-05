'use strict';
// [b509] PREDICT pica pe BTC la fiecare 2 minute: `Math.min(...wide.map(...))` cu zeci de mii de
// lichidari depasea stiva ("Maximum call stack size exceeded"). Cu multe evenimente trebuie sa mearga.
const N = 200000;
const NOW = 1_800_000_000_000;
jest.mock('../../server/services/liqStore', () => ({
    events: jest.fn(() => Array.from({ length: 200000 }, (_, i) => ({ ts: 1_800_000_000_000 - 3600000 * 24 + i, side: i % 2 ? 'long' : 'short', usd: 1000 }))),
}));
jest.mock('../../server/services/liqPredictContext', () => ({ getContext: jest.fn(async () => ({ crowd: null, oi: null })) }));
jest.mock('../../server/services/liqPredictStore', () => ({ HORIZONS_MS: [3600000], stats: jest.fn(() => ({})) }));
const svc = require('../../server/services/liqPredictService');

test('cu 200.000 de lichidari nu mai depaseste stiva', async () => {
    await expect(svc.computeFor('BTCUSDT', NOW)).resolves.toBeTruthy();
});
