'use strict';
const { _computeUserOwnership } = require('../../server/services/serverAT');
describe('_computeUserOwnership for sync payload', () => {
  test('present client → entryOwner CLIENT, backstop SERVER', () => {
    const o = _computeUserOwnership({ clientPresent: true, atActive: true, credsValid: true, cutoverActive: true });
    expect(o.entryOwner).toBe('CLIENT');
    expect(o.exitOwner.disasterBackstop).toBe('SERVER');
  });
  test('absent client + cutover → entryOwner SERVER', () => {
    const o = _computeUserOwnership({ clientPresent: false, atActive: true, credsValid: true, cutoverActive: true });
    expect(o.entryOwner).toBe('SERVER');
  });
});

// ─── [SP2-b 2026-06-07] full ownership pass-through + glue fail-closed ───
describe('SP2-b full ownership', () => {
  test('_computeUserOwnership honors fullServerOwnership (present client → SERVER)', () => {
    const o = _computeUserOwnership({ clientPresent: true, atActive: true, credsValid: true, cutoverActive: true, fullServerOwnership: true });
    expect(o.entryOwner).toBe('SERVER');
    expect(o.exitOwner.disasterBackstop).toBe('SERVER');
  });
  test('serverFullyOwnsEntries exported, boolean, fail-closed for non-cutover users', () => {
    const { serverFullyOwnsEntries } = require('../../server/services/serverAT');
    expect(typeof serverFullyOwnsEntries).toBe('function');
    // NOTE: migrationFlags loads the LIVE data/migration_flags.json — uid=1's
    // value depends on deployment state, so only assert it's boolean. A user
    // NOT in sp2_cutover_users.json must be false regardless of flags
    // (computeFullOwnership requires isCutover) — the stable invariant.
    expect(typeof serverFullyOwnsEntries(1)).toBe('boolean');
    expect(serverFullyOwnsEntries(999999)).toBe(false);
  });
});

// ─── [b475] puntea: cheile reale sunt salvate cu mode 'live'; regula vorbeste 'real' ───
describe('[b475] creds vocabulary bridge', () => {
  const { _ownershipCredsMode } = require('../../server/services/serverAT');
  const { computeFullOwnership } = require('../../server/services/ownership');
  test("DB 'live' keys are REAL for the ownership rule; testnet stays testnet; anything else is unknown", () => {
    expect(_ownershipCredsMode('live')).toBe('real');
    expect(_ownershipCredsMode('real')).toBe('real');
    expect(_ownershipCredsMode('testnet')).toBe('testnet');
    expect(_ownershipCredsMode(null)).toBeNull();
    expect(_ownershipCredsMode('demo')).toBeNull();
  });
  test('a cutover user live on REAL keys is now server-owned (phone engine locked) when REAL is enabled', () => {
    const base = { flagFull: true, flagRealEnabled: true, isCutover: true, engineMode: 'live' };
    expect(computeFullOwnership({ ...base, credsMode: _ownershipCredsMode('live') })).toBe(true);
    expect(computeFullOwnership({ ...base, flagRealEnabled: false, credsMode: _ownershipCredsMode('live') })).toBe(false);
  });
});
