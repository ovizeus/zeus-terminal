'use strict';
// [b531] plicul: stergere per cont + mesaj de bun venit la prima intrare (doar conturile noi).
const inbox = require('../../server/services/inbox');
const db = require('../../server/services/database');

const U1 = 920001, U2 = 920002, U3 = 920003;

afterAll(() => {
    try {
        db.db.prepare('DELETE FROM inbox_reads WHERE user_id IN (?, ?, ?)').run(U1, U2, U3);
        db.db.prepare('DELETE FROM inbox_messages WHERE user_id IN (?, ?, ?)').run(U1, U2, U3);
    } catch (_) { /* */ }
});

test('delete hides a message only for that account (global stays for others)', () => {
    const g = inbox.post({ kind: 'announcement', title: 'b531 global' });
    expect(inbox.remove(U1, [g])).toBe(1);
    expect(inbox.list(U1).items.map((m) => m.id)).not.toContain(g);
    expect(inbox.list(U2).items.map((m) => m.id)).toContain(g);
});

test('a deleted unread message no longer counts as unread', () => {
    const before = inbox.list(U1).unread;
    const id = inbox.post({ userId: U1, kind: 'account', title: 'b531 unread' });
    expect(inbox.list(U1).unread).toBe(before + 1);
    inbox.remove(U1, [id]);
    expect(inbox.list(U1).unread).toBe(before);
});

test('delete works on an already-read message too', () => {
    const id = inbox.post({ userId: U1, kind: 'account', title: 'b531 read then delete' });
    inbox.markRead(U1, [id]);
    expect(inbox.remove(U1, [id])).toBe(1);
    expect(inbox.list(U1).items.map((m) => m.id)).not.toContain(id);
});

test('cannot delete someone else\'s personal message', () => {
    const p = inbox.post({ userId: U1, kind: 'account', title: 'b531 private' });
    expect(inbox.remove(U2, [p])).toBe(0);
    expect(inbox.list(U1).items.map((m) => m.id)).toContain(p);
});

test('remove "read" clears only the read ones', () => {
    const a = inbox.post({ userId: U2, kind: 'account', title: 'b531 a' });
    const b = inbox.post({ userId: U2, kind: 'account', title: 'b531 b' });
    inbox.markRead(U2, [a]);
    inbox.remove(U2, 'read');
    const ids = inbox.list(U2).items.map((m) => m.id);
    expect(ids).not.toContain(a);
    expect(ids).toContain(b);
});

describe('welcome message', () => {
    test('new account gets it once', () => {
        expect(inbox.ensureWelcome({ id: U3, created_at: '2026-12-07 10:00:00' })).toBe(true);
        expect(inbox.ensureWelcome({ id: U3, created_at: '2026-12-07 10:00:00' })).toBe(false);
        const w = inbox.list(U3).items.filter((m) => m.title === inbox.WELCOME_TITLE);
        expect(w.length).toBe(1);
        expect(w[0].kind).toBe('account');
        expect(w[0].body).toMatch(/DEMO/);
        expect(w[0].body.length).toBeLessThanOrEqual(inbox.MAX_BODY);
    });
    test('deleting it does not bring it back', () => {
        const w = inbox.list(U3).items.find((m) => m.title === inbox.WELCOME_TITLE);
        inbox.remove(U3, [w.id]);
        expect(inbox.ensureWelcome({ id: U3, created_at: '2026-12-07 10:00:00' })).toBe(false);
        expect(inbox.list(U3).items.some((m) => m.title === inbox.WELCOME_TITLE)).toBe(false);
    });
    test('accounts created before the launch day do not get it', () => {
        expect(inbox.ensureWelcome({ id: U2, created_at: '2026-11-29 12:00:00' })).toBe(false);
        expect(inbox.list(U2).items.some((m) => m.title === inbox.WELCOME_TITLE)).toBe(false);
    });
});

describe('routes', () => {
    const router = require('../../server/routes/inbox');
    const call = (path, method, user, body) => {
        const layer = router.stack.find((l) => l.route && l.route.path === path && l.route.methods[method]);
        let status = 200, out = null;
        const res = { status(c) { status = c; return this; }, json(b) { out = b; } };
        const fns = layer.route.stack.map((s) => s.handle);
        let i = 0; const next = () => { const f = fns[i++]; if (f) f({ user, body, query: {}, ip: '127.0.0.1' }, res, next); };
        next();
        return { status, out };
    };
    test('POST /delete needs login and deletes for the caller', () => {
        expect(call('/delete', 'post', null, { ids: [1] }).status).toBe(401);
        const id = inbox.post({ userId: U1, kind: 'account', title: 'b531 via route' });
        const r = call('/delete', 'post', { id: U1 }, { ids: [id] });
        expect(r.out.ok).toBe(true);
        expect(r.out.deleted).toBe(1);
        expect(inbox.list(U1).items.map((m) => m.id)).not.toContain(id);
    });
    test('GET / survives an unknown user (no welcome, still answers)', () => {
        const r = call('/', 'get', { id: 920099 }, {});
        expect(r.out.ok).toBe(true);
    });
});
