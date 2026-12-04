import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useInboxStore, inboxBadge, inboxWhen } from '../inboxStore'

// [b471] plicul de mesaje din antet
describe('inbox store', () => {
  beforeEach(() => { useInboxStore.setState({ items: [], unread: 0, loaded: false }) })
  it('badge text caps at 9+', () => {
    expect(inboxBadge(3)).toBe('3')
    expect(inboxBadge(12)).toBe('9+')
  })
  it('relative times in English', () => {
    const now = Date.UTC(2026, 11, 4, 12, 0, 0)
    expect(inboxWhen(now - 20_000, now)).toBe('just now')
    expect(inboxWhen(now - 5 * 60_000, now)).toBe('5 min ago')
    expect(inboxWhen(now - 3 * 3_600_000, now)).toBe('3 h ago')
    expect(inboxWhen(now - 26 * 3_600_000, now)).toBe('yesterday')
  })
  it('loads messages and the unread count from the server', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, unread: 2, items: [{ id: 1, kind: 'update', title: 'x', body: '', link: '', createdAt: 1, read: false, global: true }] }) })
    vi.stubGlobal('fetch', f)
    await useInboxStore.getState().load()
    expect(useInboxStore.getState().unread).toBe(2)
    expect(useInboxStore.getState().items).toHaveLength(1)
    vi.unstubAllGlobals()
  })
  it('mark all read clears the badge at once and posts with the CSRF header', async () => {
    useInboxStore.setState({ unread: 2, items: [{ id: 1, kind: 'update', title: 'x', body: '', link: '', createdAt: 1, read: false, global: true }], loaded: true })
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, unread: 0 }) })
    vi.stubGlobal('fetch', f)
    const p = useInboxStore.getState().markAllRead()
    expect(useInboxStore.getState().unread).toBe(0)
    await p
    const [url, opts] = f.mock.calls[0]
    expect(url).toBe('/api/inbox/read')
    expect(opts.headers['X-Zeus-Request']).toBe('1')
    expect(JSON.parse(opts.body)).toEqual({ all: true })
    vi.unstubAllGlobals()
  })
})
