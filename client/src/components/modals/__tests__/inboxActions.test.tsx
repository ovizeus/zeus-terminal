import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, fireEvent, waitFor } from '@testing-library/react'
import { InboxModal } from '../InboxModal'
import { useInboxStore, type InboxItem } from '../../../stores/inboxStore'

// [b531] operatorul: fiecare mesaj se poate bifa ca citit si sterge; mesajele citite se pot sterge toate.
const mk = (id: number, read: boolean): InboxItem => ({ id, kind: 'account', title: 'Msg ' + id, body: 'b', link: '', createdAt: Date.now(), read, global: false })

let calls: { url: string; body: any }[] = []
beforeEach(() => {
  calls = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init && init.body) calls.push({ url, body: JSON.parse(String(init.body)) })
    if (url === '/api/inbox') return { ok: true, json: async () => ({ ok: true, unread: 1, items: [mk(1, false), mk(2, true)] }) }
    return { ok: true, json: async () => ({ ok: true, unread: 0 }) }
  }))
  useInboxStore.setState({ items: [mk(1, false), mk(2, true)], unread: 1, loaded: true })
})
afterEach(() => { vi.unstubAllGlobals() })

describe('InboxModal — mark read / delete', () => {
  it('Mark read on one message posts only its id and clears its New', async () => {
    const { getAllByRole, container } = render(<InboxModal visible onClose={() => {}} />)
    await waitFor(() => expect(container.querySelectorAll('.zt-inbox-item').length).toBe(2))
    const btn = getAllByRole('button', { name: /mark .*as read/i })
    expect(btn).toHaveLength(1)
    fireEvent.click(btn[0])
    await waitFor(() => expect(calls.some((c) => c.url === '/api/inbox/read' && c.body.ids?.[0] === 1)).toBe(true))
    expect(useInboxStore.getState().unread).toBe(0)
    expect(container.querySelector('.zt-inbox-item.unread')).toBeNull()
  })
  it('Delete removes the message from the list and posts its id', async () => {
    const { getAllByRole, container } = render(<InboxModal visible onClose={() => {}} />)
    await waitFor(() => expect(container.querySelectorAll('.zt-inbox-item').length).toBe(2))
    fireEvent.click(getAllByRole('button', { name: /delete message/i })[1])
    expect(container.querySelectorAll('.zt-inbox-item').length).toBe(1)
    await waitFor(() => expect(calls.some((c) => c.url === '/api/inbox/delete' && c.body.ids?.[0] === 2)).toBe(true))
  })
  it('Delete read clears only the read ones', async () => {
    const { getByText, container } = render(<InboxModal visible onClose={() => {}} />)
    await waitFor(() => expect(container.querySelectorAll('.zt-inbox-item').length).toBe(2))
    fireEvent.click(getByText('Delete read'))
    expect(container.textContent).toContain('Msg 1')
    expect(container.textContent).not.toContain('Msg 2')
    await waitFor(() => expect(calls.some((c) => c.url === '/api/inbox/delete' && c.body.read === true)).toBe(true))
  })
  it('closing the window does not mark everything read any more', async () => {
    const onClose = vi.fn()
    const { getByLabelText } = render(<InboxModal visible onClose={onClose} />)
    fireEvent.click(getByLabelText('Close messages'))
    expect(onClose).toHaveBeenCalled()
    expect(calls.some((c) => c.url === '/api/inbox/read')).toBe(false)
  })
})
