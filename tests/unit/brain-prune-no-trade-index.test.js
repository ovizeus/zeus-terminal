'use strict';
// [2026-11-29] Curatarea randurilor NO_TRADE ingheta serverul ~48 s (masurat pe baza vie de 9 GB):
// interogarea folosea idx_bd_linked (linked_seq IS NULL) = aproape toata tabela, cand ramaneau sub
// un lot. Index partial doar pe randurile pe care regula le poate sterge, mars pe varsta (ts).
// Regula de stergere NU se schimba: NO_TRADE + nelegat + mai vechi de 30 de zile, orice actiune.
const fs = require('fs');
const os = require('os');
const path = require('path');

const DAY = 86400000;
let api, db;
beforeAll(() => {
    process.env.ZEUS_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zeus-prune-idx-')), 'test.db');
    api = require('../../server/services/database');
    db = api.db;
});
afterEach(() => { db.exec('DELETE FROM brain_decisions;'); });

const row = (action, ageDays, linked, tier) => api.bdInsert(
    `s_${action}_${ageDays}_${linked}_${Math.random()}`, 1, 'BTCUSDT',
    Date.now() - ageDays * DAY, 1, 'direct', tier, 60, 'long', action, linked, {}, 'DEMO');

describe('curatarea NO_TRADE merge pe index, nu pe toata tabela', () => {
    test('indexul partial exista', () => {
        const r = db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_bd_notrade_ts'").get();
        expect(r && r.sql).toMatch(/\(ts\)\s+WHERE final_tier = 'NO_TRADE' AND linked_seq IS NULL/);
    });
    test('planul interogarii foloseste indexul si se opreste la varsta ceruta', () => {
        const sql = api._bdPruneNoTradeSql;
        const plan = db.prepare('EXPLAIN QUERY PLAN ' + sql).all(Date.now(), 1000).map((x) => x.detail).join(' | ');
        expect(plan).toMatch(/idx_bd_notrade_ts \(ts<\?\)/);
        expect(plan).not.toMatch(/idx_bd_linked/);
    });
    test('aceeasi regula: orice actiune NO_TRADE nelegata si veche pleaca; restul raman', async () => {
        row('no_trade', 40, null, 'NO_TRADE');
        row('blocked_gates', 40, null, 'NO_TRADE');      // sub 90 z, dar NO_TRADE → pleaca la 30
        row('no_trade', 10, null, 'NO_TRADE');           // tanar → ramane
        row('no_trade', 400, 55, 'NO_TRADE');            // legat → ramane mereu
        row('blocked_gates', 40, null, 'SMALL');         // alta treapta → ramane
        await api.bdPrune();
        const left = db.prepare('SELECT final_action a, final_tier t, linked_seq l FROM brain_decisions ORDER BY ts').all()
            .map((r) => `${r.a}/${r.t}/${r.l}`).sort();
        expect(left).toEqual(['blocked_gates/SMALL/null', 'no_trade/NO_TRADE/55', 'no_trade/NO_TRADE/null']);
    });
});
