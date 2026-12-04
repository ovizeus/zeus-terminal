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
