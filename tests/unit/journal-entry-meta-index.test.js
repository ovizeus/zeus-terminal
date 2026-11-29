'use strict';
// [2026-11-29] Aplicatia statea pe CONNECTING: Journal-ul cerea metadatele de intrare cu
// `user_id = ? AND linked_seq IN (...) ORDER BY ts`, iar planificatorul lua idx_bd_user_ts, adica
// TOATE deciziile contului (27 s masurate pe baza vie de 10 GB, server oprit in tot acest timp).
// Cautarea trebuie sa mearga pe idx_bd_linked (13 ms).
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const request = require('supertest');

let api, db, app;
beforeAll(() => {
    process.env.ZEUS_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zeus-journal-idx-')), 'test.db');
    api = require('../../server/services/database');
    db = api.db;
    app = express();
    app.use((req, _res, next) => { req.user = { id: 1 }; next(); });
    app.use('/api/journal', require('../../server/routes/journal'));
});
afterEach(() => { db.exec('DELETE FROM brain_decisions;'); jest.restoreAllMocks(); });

const dec = (id, uid, seq, ts, regime) => api.bdInsert(
    id, uid, 'BTCUSDT', ts, 1, 'direct', 'SMALL', 60, 'long', 'entry', seq,
    { regime, confScore: 70, finalTier: 'SMALL' }, 'DEMO');

describe('metadatele de intrare din Journal se cauta dupa numarul tranzactiei', () => {
    test('planul foloseste idx_bd_linked, nu indexul pe cont', () => {
        const sql = api._bdMetaBySeqsSql(3);
        const plan = db.prepare('EXPLAIN QUERY PLAN ' + sql).all(1, 11, 12, 13).map((x) => x.detail).join(' | ');
        expect(plan).toMatch(/idx_bd_linked \(linked_seq=\?\)/);
        expect(plan).not.toMatch(/idx_bd_user_ts/);
    });
    test('doar contul cerut, doar numerele cerute, cel mai vechi primul', () => {
        dec('a', 1, 11, 2000, 'RANGE');
        dec('b', 1, 11, 1000, 'TREND');
        dec('c', 2, 11, 1500, 'ALT_CONT');
        dec('d', 1, 99, 1500, 'ALT_NUMAR');
        const rows = api.bdMetaBySeqs(1, [11, 12]);
        expect(rows.map((r) => JSON.parse(r.data).regime)).toEqual(['TREND', 'RANGE']);
        expect(api.bdMetaBySeqs(1, [])).toEqual([]);
    });
    test('ruta Journal trece prin aceasta cautare si ataseaza entryMeta', async () => {
        db.pragma('foreign_keys = OFF'); // baza temporara n-are utilizatorul 1
        db.prepare("INSERT INTO at_closed (seq, user_id, data, closed_at) VALUES (11, 1, ?, datetime('now'))")
            .run(JSON.stringify({ seq: 11, symbol: 'BTCUSDT', side: 'LONG', ts: 1000, closeTs: 2000, closePnl: 1, price: 100, size: 10 }));
        dec('a', 1, 11, 1000, 'TREND');
        const spy = jest.spyOn(api, 'bdMetaBySeqs');
        const res = await request(app).get('/api/journal?limit=60');
        expect(spy).toHaveBeenCalledWith(1, [11]);
        expect(res.body.trades[0].entryMeta).toMatchObject({ regime: 'TREND', conf: 70, tier: 'SMALL' });
    });
});
