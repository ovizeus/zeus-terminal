import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent, screen, waitFor } from '@testing-library/react'
import { AnnounceCard } from '../sections/AnnounceCard'

// [b473] Admin → Support / Ops: mesaj in plicul utilizatorilor
describe('AnnounceCard', () => {
  it('asks for confirmation before sending to everyone, then posts with the CSRF header', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true, id: 7 }) })
    vi.stubGlobal('fetch', f)
    render(<AnnounceCard />)
    fireEvent.change(screen.getByPlaceholderText('Title (max 120)'), { target: { value: 'Maintenance tonight' } })
    fireEvent.click(screen.getByText('Send'))
    expect(f).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Confirm: send to everyone'))
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1))
    const [url, opts] = f.mock.calls[0]
    expect(url).toBe('/api/inbox/broadcast')
    expect(opts.headers['X-Zeus-Request']).toBe('1')
    expect(JSON.parse(opts.body)).toMatchObject({ title: 'Maintenance tonight', kind: 'announcement' })
    await screen.findByText('Sent to every account.')
    vi.unstubAllGlobals()
  })
  it('one account needs a valid email before Send is enabled', () => {
    render(<AnnounceCard />)
    fireEvent.change(screen.getByLabelText('To'), { target: { value: 'one' } })
    fireEvent.change(screen.getByPlaceholderText('Title (max 120)'), { target: { value: 'Hi' } })
    expect((screen.getByText('Send') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByPlaceholderText('user@email.com'), { target: { value: 'a@b.co' } })
    expect((screen.getByText('Send') as HTMLButtonElement).disabled).toBe(false)
  })
})
