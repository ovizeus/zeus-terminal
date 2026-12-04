'use strict';
// [2026-12-04] b471 — căsuța de mesaje (plicul din antet). Rulează pe baza de test, nu pe producție.
const inbox = require('../../server/services/inbox');
const db = require('../../server/services/database');

const U1 = 910001, U2 = 910002;

test('the first "What\'s new" message exists for everyone', () => {
    const r = inbox.list(U1);
    expect(r.items.some((m) => m.kind === 'update' && m.global)).toBe(true);
});

test('personal messages reach only their owner; globals reach everyone', () => {
    const g = inbox.post({ kind: 'announcement', title: 'Maintenance tonight', body: '22:00 UTC' });
    const p = inbox.post({ userId: U1, kind: 'account', title: 'Your account was approved' });
    expect(g).toBeGreaterThan(0); expect(p).toBeGreaterThan(0);
    const a = inbox.list(U1).items.map((m) => m.id);
    const b = inbox.list(U2).items.map((m) => m.id);
    expect(a).toEqual(expect.arrayContaining([g, p]));
    expect(b).toContain(g);
    expect(b).not.toContain(p);
});

test('unread count drops when marked read, per account', () => {
    const before1 = inbox.list(U1).unread, before2 = inbox.list(U2).unread;
    const id = inbox.post({ kind: 'update', title: 'New version' });
    expect(inbox.list(U1).unread).toBe(before1 + 1);
    inbox.markRead(U1, [id]);
    expect(inbox.list(U1).unread).toBe(before1);
    expect(inbox.list(U2).unread).toBe(before2 + 1);
    inbox.markRead(U2, 'all');
    expect(inbox.list(U2).unread).toBe(0);
});

test('cannot mark someone else\'s personal message', () => {
    const p = inbox.post({ userId: U1, kind: 'account', title: 'private' });
    expect(inbox.markRead(U2, [p])).toBe(0);
});

test('bad input is refused', () => {
    expect(inbox.post({ kind: 'spam', title: 'x' })).toBeNull();
    expect(inbox.post({ kind: 'update', title: '   ' })).toBeNull();
    expect(inbox.post({ userId: -3, kind: 'update', title: 'x' })).toBeNull();
    const id = inbox.post({ kind: 'update', title: 'x', link: 'https://evil.example' });
    expect(inbox.list(U1).items.find((m) => m.id === id).link).toBe('');
});

afterAll(() => { try { db.db.prepare('DELETE FROM inbox_reads WHERE user_id IN (?, ?)').run(U1, U2); } catch (_) { /* */ } });

// [b473] anunt din Admin: catre toti sau catre un cont dupa email
describe('broadcast route', () => {
    const router = require('../../server/routes/inbox');
    const call = (user, body) => {
        const layer = router.stack.find((l) => l.route && l.route.path === '/broadcast');
        let status = 200, out = null;
        const res = { status(c) { status = c; return this; }, json(b) { out = b; } };
        const fns = layer.route.stack.map((s) => s.handle);
        let i = 0; const next = () => { const f = fns[i++]; if (f) f({ user, body, ip: '127.0.0.1' }, res, next); };
        next();
        return { status, out };
    };
    test('only admins can send', () => {
        expect(call({ id: U1, role: 'user' }, { title: 'x' }).status).toBe(403);
    });
    test('unknown email is refused, known email reaches only that account', () => {
        expect(call({ id: 1, role: 'admin' }, { title: 'Hi', email: 'nobody-' + Date.now() + '@example.com' }).status).toBe(404);
        const email = 'inbox-' + Date.now() + '@example.com';
        db.db.prepare("INSERT INTO users (email, password_hash, role) VALUES (?, 'x', 'user')").run(email);
        const uid = db.findUserByEmail(email).id;
        const r = call({ id: 1, role: 'admin' }, { title: 'Personal hello', email });
        expect(r.out && r.out.ok).toBe(true);
        expect(inbox.list(uid).items.some((m) => m.id === r.out.id && !m.global)).toBe(true);
        expect(inbox.list(U2).items.some((m) => m.id === r.out.id)).toBe(false);
    });
});
