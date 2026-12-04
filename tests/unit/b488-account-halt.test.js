'use strict';
// [b488] Decis de operator (4 dec 2026, varianta A): drift-ul pozitiilor UNUI cont opreste intrarile
// DOAR pentru acel cont. Pana acum armă GLOBAL_HALT: 30 nov 07:31 → 4 dec 17:19 nimeni n-a intrat
// in nicio tranzactie din cauza unei pozitii dbOnly a contului 1.
const fs = require('fs');
const path = require('path');

describe('[b488] per-account halt state', () => {
  let at, telegramMock;
  beforeEach(() => {
    jest.resetModules();
    telegramMock = { sendToUser: jest.fn(() => Promise.resolve(true)), sendToAll: jest.fn(), alertCritical: jest.fn(),
      escapeMarkdown: (t) => String(t == null ? '' : t).replace(/([_*`\[])/g, '\\$1') };
    jest.doMock(path.resolve(__dirname, '../../server/services/telegram'), () => telegramMock);
    at = require('../../server/services/serverAT');
    const database = require('../../server/services/database');
    require('../helpers/seedUser').seedUser(database, 1);
    require('../helpers/seedUser').seedUser(database, 2);
    at.setGlobalHalt(false, 1, 'test_reset');
    at.setUserHalt(1, false, 'test_reset');
    at.setUserHalt(2, false, 'test_reset');
    telegramMock.sendToUser.mockClear();
  });

  test('halting one account does not halt another, nor the whole server', () => {
    at.setUserHalt(1, true, 'DRIFT_DETECTED:{"dbOnly":1}');
    expect(at.isUserHaltActive(1)).toBe(true);
    expect(at.isUserHaltActive(2)).toBe(false);
    expect(at.isGlobalHaltActive()).toBe(false);
    expect(at.getUserHaltState(1)).toMatchObject({ active: true, reason: expect.stringMatching(/DRIFT/) });
  });

  test('the account owner is told once, on the transition, that only their account is blocked', () => {
    at.setUserHalt(1, true, 'DRIFT_DETECTED:a');
    at.setUserHalt(1, true, 'DRIFT_DETECTED:b');
    expect(telegramMock.sendToUser).toHaveBeenCalledTimes(1);
    expect(telegramMock.sendToUser.mock.calls[0][0]).toBe(1);
    expect(telegramMock.sendToUser.mock.calls[0][1]).toMatch(/your account/i);
    at.setUserHalt(1, false, 'RECOVERY_BOOT_COMPLETE');
    expect(at.isUserHaltActive(1)).toBe(false);
  });
});

describe('[b488] wiring', () => {
  const ROOT = path.join(__dirname, '..', '..');
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

  test('drift arms the ACCOUNT halt, never the global one', () => {
    const src = read('server/services/driftChecker.js');
    expect(src).toMatch(/setUserHalt\(userId, true, 'DRIFT_DETECTED:'/);
    expect(src).not.toMatch(/setGlobalHalt\(true, userId, 'DRIFT_DETECTED/);
  });

  test('every entry path that checks the global halt also checks the account halt', () => {
    const at = read('server/services/serverAT.js');
    const tr = read('server/routes/trading.js');
    expect((at.match(/(?<!function )isUserHaltActive\((userId|entry\.userId)\)/g) || []).length).toBe(4);
    expect((tr.match(/isUserHaltActive\(/g) || []).length).toBe(3);
  });

  test('recovery boot lifts the account halt for clean users, like the global one', () => {
    expect(read('server/services/recoveryBoot.js')).toMatch(/setUserHalt\(uid, false, 'RECOVERY_BOOT_COMPLETE'\)/);
  });
});
