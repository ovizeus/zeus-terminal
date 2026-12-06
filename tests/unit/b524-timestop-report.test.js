'use strict';
// [b524] Raportul din umbra include time-stop-ul (b523) si marcajul dslSlMoved.
const { build } = require('../../server/services/ml/_ring5/shadowReport');

const tr = (userId, closePnl, ts, mark) => Object.assign({ userId, autoTrade: true, symbol: 'BTCUSDT', side: 'LONG', ts: 1, closePnl }, ts ? { _tsShadow: ts } : {}, mark || {});

describe('raport umbra — time-stop + SL nemutat', () => {
    const trades = [
        // taiat la 10 min la −30 in loc de −100 → +70
        tr(1, -100, { '10': { cut: true, pnl: -30 }, '20': { cut: true, pnl: -60 } }, { dslSlMoved: false }),
        // taiat la 10 min la −5, dar a iesit pe +50 → castigator pierdut, −55
        tr(1, 50, { '10': { cut: true, pnl: -5 } }, { dslSlMoved: true }),
        // a fost pe plus → nu se taie
        tr(2, 20, { '10': { cut: false, pnl: 8 } }, { dslSlMoved: true }),
        // fara umbra (vechi) → nu intra la time-stop
        tr(2, -40),
    ];
    const r = build(trades, [], [0.3], [10, 20, 30]);

    test('pe fiecare prag: cate au umbra, cate s-ar taia, real vs umbra, efect, castigatori pierduti', () => {
        const ts = r.total.timeStop;
        expect(ts.checkpoints).toEqual([10, 20, 30]);
        expect(ts['10']).toEqual({ n: 3, cut: 2, winnersCut: 1, realCut: -50, shadowCut: -35, effect: 15 });
        expect(ts['20']).toEqual({ n: 1, cut: 1, winnersCut: 0, realCut: -100, shadowCut: -60, effect: 40 });
        expect(ts['30']).toEqual({ n: 0, cut: 0, winnersCut: 0, realCut: 0, shadowCut: 0, effect: 0 });
    });

    test('marcajul SL: mutat / nemutat / fara marcaj, cu PnL', () => {
        expect(r.total.dslMark).toEqual({ moved: { n: 2, pnl: 70 }, notMoved: { n: 1, pnl: -100 }, unknown: { n: 1, pnl: -40 } });
        expect(r.perUser['2'].dslMark.moved).toEqual({ n: 1, pnl: 20 });
    });

    test('fara pragurile de time-stop raportul vechi ramane cum era', () => {
        const old = build(trades, [], [0.3]);
        expect(old.total.timeStop.checkpoints).toEqual([]);
        expect(old.total.breakeven.trades).toBe(4);
    });

    test('ruta trimite pragurile din timeStopShadow', () => {
        const src = require('fs').readFileSync(require('path').join(__dirname, '../../server/routes/ring5.js'), 'utf8');
        expect(src).toMatch(/shadowReport\.build\(trades, audits, breakevenShadow\.THRESHOLDS, timeStopShadow\.CHECKPOINTS_MIN\)/);
    });
});
