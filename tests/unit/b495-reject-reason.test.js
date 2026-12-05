'use strict';
// [b495] Punctul 4 din sesiunea de drift: cand creierul vrea sa intre si serverul refuza, jurnalul
// deciziilor scria doar `at_rejected`. Acum scrie motivul real (ACCOUNT_HALT, GLOBAL_HALT, AT_DISABLED…).
const path = require('path');
const fs = require('fs');
const os = require('os');
const TEST_DB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'b495-rr-'));
process.env.ZEUS_DB_PATH = path.join(TEST_DB_DIR, 'test.db');

const { db } = require('../../server/services/database');
const serverAT = require('../../server/services/serverAT');
require('../../server/services/exchangeInfo')._setFiltersForTest('BTCUSDT', { stepSize: '0.001', tickSize: '0.10', minNotional: 5 });

function seedUser(uid) { try { db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, access_level) VALUES (?, ?, ?, 'full')").run(uid, `u${uid}@test.local`, 'x'); } catch (_) {} }
const D = () => ({ symbol: 'BTCUSDT', priceTs: Date.now(), price: 1000, fusion: { decision: 'MEDIUM', dir: 'LONG', confidence: 70, score: 5 }, regime: { regime: 'TREND' } });
const STC = { size: 100, lev: 10, slPct: 1, rr: 2, maxPos: 10, cooldownMs: 0 };

beforeEach(() => { seedUser(1); serverAT.reset(1); serverAT.toggleActive(1, true, 'demo'); serverAT.setUserHalt(1, false, 't'); serverAT.setGlobalHalt(false, 1, 't'); });
afterAll(() => { try { serverAT.setUserHalt(1, false, 't'); } catch (_) {} });

test('a refusal leaves its real reason, read once', () => {
  serverAT.setUserHalt(1, true, 'DRIFT_DETECTED:{"dbOnly":1}');
  expect(serverAT.processBrainDecision(D(), STC, 1)).toBeNull();
  expect(serverAT.takeLastRejectReason(1)).toBe('ACCOUNT_HALT');
  expect(serverAT.takeLastRejectReason(1)).toBe(null);
});

test('a reason from an earlier refusal never sticks to a later decision', () => {
  serverAT.setUserHalt(1, true, 'DRIFT_DETECTED:x');
  serverAT.processBrainDecision(D(), STC, 1);
  serverAT.setUserHalt(1, false, 't');
  serverAT.processBrainDecision({ symbol: 'BTCUSDT' }, STC, 1); // refuz fara motiv (decizie incompleta)
  expect(serverAT.takeLastRejectReason(1)).toBe(null);
});

test('the brain writes the real reason, with at_rejected only as fallback', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../../server/services/serverBrain.js'), 'utf8');
  expect(src).toMatch(/blockedReason: entry \? null : \(\(serverAT\.takeLastRejectReason && serverAT\.takeLastRejectReason\(userId\)\) \|\| 'at_rejected'\)/);
});
