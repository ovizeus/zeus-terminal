'use strict';
// [b495] Reconcilierea lasa o urma per cont si bursa (ce a vazut pe bursa vs ce urmarea) — pe 30 nov
// n-am putut afla de ce n-a inchis singura pozitia adoptata. Si starea opririi pe cont ajunge in aplicatie.
const fs = require('fs');
const path = require('path');

describe('[b495] reconciliation trace + account halt in app state', () => {
  let at;
  beforeEach(() => {
    jest.resetModules();
    jest.doMock(path.resolve(__dirname, '../../server/services/telegram'), () => ({ sendToUser: jest.fn(() => Promise.resolve(true)), sendToAll: jest.fn(), alertCritical: jest.fn(), escapeMarkdown: (t) => String(t) }));
    at = require('../../server/services/serverAT');
    require('../helpers/seedUser').seedUser(require('../../server/services/database'), 1);
    at.setUserHalt(1, false, 'test_reset');
  });

  test('the trace records the last view per exchange and is empty for an unseen account', () => {
    expect(at.getReconSnapshot(999)).toEqual({});
    at._noteReconView(1, 'binance', { held: 0, tracked: 1, outcome: 'skip_empty' });
    const s = at.getReconSnapshot(1);
    expect(s.binance).toMatchObject({ held: 0, tracked: 1, outcome: 'skip_empty' });
    expect(typeof s.binance.ts).toBe('number');
  });

  test('every way out of a recon pass for an account leaves a trace (source check)', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../server/services/serverAT.js'), 'utf8');
    for (const o of ['no_creds', 'query_failed', 'skip_empty', 'ok']) expect(src).toContain(`outcome: '${o}'`);
  });

  test('the app state carries the account halt with its reason', () => {
    at.setUserHalt(1, true, 'DRIFT_DETECTED:{"dbOnly":1}');
    const st = at.getFullState(1);
    expect(st.accountHalt).toMatchObject({ active: true, reason: expect.stringMatching(/^DRIFT_DETECTED/) });
    at.setUserHalt(1, false, 'x');
    expect(at.getFullState(1).accountHalt.active).toBe(false);
  });
});

describe('[b495] POST /api/at/halt/resume', () => {
  const src = require('fs').readFileSync(require('path').resolve(__dirname, '../../server.js'), 'utf8');
  const i = src.indexOf("app.post('/api/at/halt/resume'");
  const body = i < 0 ? '' : src.slice(i, src.indexOf('\n});', i));
  test('exists, needs a logged-in user, and only touches THAT user', () => {
    expect(i).toBeGreaterThan(-1);
    expect(body).toMatch(/if \(!req\.user\) return res\.status\(401\)/);
    expect(body).toMatch(/resumeAccount\(req\.user\.id\)/);
  });
  test('refusal is 409 and says why; a quick double tap is throttled', () => {
    expect(body).toMatch(/status\(r\.ok \? 200 : 409\)/);
    expect(body).toMatch(/429/);
  });
});
