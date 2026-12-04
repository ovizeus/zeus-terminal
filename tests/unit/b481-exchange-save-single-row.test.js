'use strict';
// [b481 2026-12-04] Gasit pe viu: uid 1 avea DOUA randuri Binance (unul vechi, din aprilie, deconectat).
// La re-salvarea cheii pe 3 dec, UPDATE-ul „ByNameAny" (WHERE user_id AND exchange) le-a atins pe AMANDOUA:
// randul vechi a devenit iar 'verified' → apare de doua ori in lista de burse conectate.
// Salvarea trebuie sa atinga DOAR randul ales.
const path = require('path');
process.env.ZEUS_DB_PATH = path.join('/tmp', 'zeus-b481-exsave-' + Date.now() + '.db');
const db = require('../../server/services/database');

test('re-saving keys updates only the chosen row, never an old disconnected duplicate', () => {
  const u = db.createUser('b481_' + Date.now() + '@t.io', 'h', 'user', 1);
  const raw = db.db;
  // rand vechi, deconectat
  raw.prepare("INSERT INTO exchange_accounts (user_id, exchange, api_key_encrypted, api_secret_encrypted, mode, status, is_active) VALUES (?, 'binance', 'oldk', 'olds', 'live', 'disconnected', 0)").run(u);
  // rand curent, activ
  const cur = raw.prepare("INSERT INTO exchange_accounts (user_id, exchange, api_key_encrypted, api_secret_encrypted, mode, status, is_active) VALUES (?, 'binance', 'k1', 's1', 'live', 'verified', 1)").run(u).lastInsertRowid;

  const id = db.saveExchangeByName(u, 'binance', 'k2', 's2', 'live', true);
  expect(id).toBe(cur);
  const rows = raw.prepare('SELECT id, status, api_key_encrypted AS k FROM exchange_accounts WHERE user_id = ? ORDER BY id').all(u);
  expect(rows.find(r => r.id === cur).k).toBe('k2');
  const old = rows.find(r => r.id !== cur);
  expect(old.status).toBe('disconnected');
  expect(old.k).toBe('oldk');
  expect(db.getConnectedExchanges(u).filter(a => a.exchange === 'binance')).toHaveLength(1);
});
