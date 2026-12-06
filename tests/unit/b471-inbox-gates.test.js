'use strict';
// [b471] plicul: conturile view-only il pot citi; anunturile se trimit doar de pe domeniul de admin.
const { classify } = require('../../server/middleware/viewerGate');
const { createAdminHostGate } = require('../../server/middleware/adminHostGate');

test('view-only accounts can read and mark the inbox, not broadcast', () => {
    expect(classify('GET', '/api/inbox').allowed).toBe(true);
    expect(classify('POST', '/api/inbox/read').allowed).toBe(true);
    expect(classify('POST', '/api/inbox/delete').allowed).toBe(true); // [b531]
    expect(classify('POST', '/api/inbox/broadcast').allowed).toBe(false);
});

test('broadcast is hidden outside the admin host', () => {
    const gate = createAdminHostGate(() => 'admin.example.com');
    let status = null, passed = false;
    gate({ path: '/api/inbox/broadcast', headers: { host: 'zeus.example.com' } }, { status(c) { status = c; return this; }, json() {} }, () => { passed = true; });
    expect(passed).toBe(false); expect(status).toBe(404);
    passed = false;
    gate({ path: '/api/inbox', headers: { host: 'zeus.example.com' } }, { status() { return this; }, json() {} }, () => { passed = true; });
    expect(passed).toBe(true);
});
