'use strict';
// [b481] Panoul Admin → Modules spunea „Brain: client" desi creierul ruleaza pe SERVER (SERVER_BRAIN_DEMO).
const { moduleLocations } = require('../../server/services/adminModuleLabels');

test('brain runs on the server when only the demo carve-out is on', () => {
  const m = moduleLocations({ SERVER_BRAIN: false, SERVER_BRAIN_DEMO: true, CLIENT_BRAIN: true });
  expect(m.brain).toEqual({ location: 'server', state: 'ok' });
});
test('autotrade runs on the server under any server flag', () => {
  expect(moduleLocations({ SERVER_AT: true }).at.location).toBe('server');
  expect(moduleLocations({ SERVER_AT_DEMO: true, CLIENT_AT: true }).at.location).toBe('server');
  expect(moduleLocations({ CLIENT_AT: true }).at.location).toBe('client');
  expect(moduleLocations({}).at).toEqual({ location: 'off', state: 'off' });
});
