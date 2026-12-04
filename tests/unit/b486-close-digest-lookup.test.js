'use strict';
// [b486] La fiecare inchidere de pozitie, cautarea ultimului digest sorta TOATE snapshoturile userului
// (TEMP B-TREE pe milioane de randuri) = ~23 s cu bucla de evenimente blocata → aplicatia nu se incarca.
const Database = require('better-sqlite3');
const { _latestDecisionDigest } = require('../../server/services/serverAT');

function mkdb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE ml_decision_snapshots (id INTEGER PRIMARY KEY, user_id INTEGER, resolved_env TEXT, symbol TEXT, decision_digest TEXT, created_at INTEGER);
           CREATE INDEX idx_mlds_user_env_ts ON ml_decision_snapshots(user_id, resolved_env, created_at);`);
  const ins = db.prepare('INSERT INTO ml_decision_snapshots (user_id,resolved_env,symbol,decision_digest,created_at) VALUES (?,?,?,?,?)');
  ins.run(1, 'DEMO', 'BTCUSDT', 'old', 100);
  ins.run(1, 'DEMO', 'BTCUSDT', 'new-demo', 300);
  ins.run(1, 'DEMO', 'ETHUSDT', 'eth', 400);
  ins.run(1, 'REAL', 'BTCUSDT', 'real', 200);
  ins.run(2, 'DEMO', 'BTCUSDT', 'other-user', 999);
  return db;
}

describe('[b486] latest decision digest on close', () => {
  test('returns the newest digest for the position env, user and symbol', () => {
    const db = mkdb();
    expect(_latestDecisionDigest(db, 1, { symbol: 'BTCUSDT', env: 'DEMO', mode: 'demo' })).toBe('new-demo');
    expect(_latestDecisionDigest(db, 1, { symbol: 'BTCUSDT', env: 'REAL', mode: 'live' })).toBe('real');
  });
  test('a live position without env checks every env and keeps the newest', () => {
    const db = mkdb();
    expect(_latestDecisionDigest(db, 1, { symbol: 'BTCUSDT', mode: 'live' })).toBe('new-demo');
  });
  test('the query walks the (user, env, time) index and never sorts the whole table', () => {
    const db = mkdb();
    const plan = db.prepare('EXPLAIN QUERY PLAN ' + _latestDecisionDigest.SQL).all(1, 'DEMO', 'BTCUSDT').map(r => r.detail).join(' | ');
    expect(plan).toMatch(/idx_mlds_user_env_ts \(user_id=\? AND resolved_env=\?\)/);
    expect(plan).not.toMatch(/TEMP B-TREE/);
  });
  test('no row → null', () => {
    expect(_latestDecisionDigest(mkdb(), 7, { symbol: 'BTCUSDT', env: 'DEMO' })).toBeNull();
  });
});
