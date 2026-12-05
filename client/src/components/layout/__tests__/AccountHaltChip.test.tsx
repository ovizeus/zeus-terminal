/** [b495] Oprirea pe cont (drift) se vede in aplicatie, cu motivul in cuvinte si butonul „Resume entries".
 *  Pana acum motivul aparea doar in jurnalul serverului si pe Telegram. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const confirmMock = vi.fn()
const postMock = vi.fn()
const toastMock = vi.fn()
vi.mock('../../common/confirmDialog', () => ({ appConfirm: (r: any) => confirmMock(r) }))
vi.mock('../../../services/api', () => ({ api: { post: (u: string, b?: any) => postMock(u, b) } }))
vi.mock('../../../data/marketDataHelpers', () => ({ toast: (...a: any[]) => toastMock(...a) }))

import { AccountHaltChip, describeHaltReason, describeResumeResult } from '../AccountHaltChip'
import { useATStore } from '../../../stores'

const DRIFT = 'DRIFT_DETECTED:{"exchangeOnly":0,"dbOnly":1,"sizeMismatch":0}'

describe('[b495] AccountHaltChip', () => {
  beforeEach(() => { confirmMock.mockReset(); postMock.mockReset(); toastMock.mockReset(); useATStore.setState({ accountHalt: null } as any) })

  it('shows nothing when the account is not paused', () => {
    const { container } = render(<AccountHaltChip />)
    expect(container.textContent).toBe('')
  })

  it('shows ENTRIES PAUSED with the reason in plain words', () => {
    useATStore.setState({ accountHalt: { active: true, reason: DRIFT, ts: 1 } } as any)
    render(<AccountHaltChip />)
    const chip = screen.getByRole('button', { name: /entries paused/i })
    expect(chip.getAttribute('title')).toMatch(/1 only in Zeus/)
  })

  it('tap → confirm → resume; a clean answer says entries are back', async () => {
    useATStore.setState({ accountHalt: { active: true, reason: DRIFT, ts: 1 } } as any)
    confirmMock.mockResolvedValue({ confirmed: true })
    postMock.mockResolvedValue({ ok: true, wasActive: true, state: { accountHalt: { active: false } } })
    render(<AccountHaltChip />)
    fireEvent.click(screen.getByRole('button', { name: /entries paused/i }))
    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/api/at/halt/resume', undefined))
    expect(confirmMock.mock.calls[0][0].confirmLabel).toBe('RESUME ENTRIES')
    await waitFor(() => expect(toastMock.mock.calls[0][0]).toMatch(/resumed/i))
    expect((useATStore.getState() as any).accountHalt.active).toBe(false)
  })

  it('cancel → nothing is sent', async () => {
    useATStore.setState({ accountHalt: { active: true, reason: DRIFT, ts: 1 } } as any)
    confirmMock.mockResolvedValue({ confirmed: false })
    render(<AccountHaltChip />)
    fireEvent.click(screen.getByRole('button', { name: /entries paused/i }))
    await waitFor(() => expect(confirmMock).toHaveBeenCalled())
    expect(postMock).not.toHaveBeenCalled()
  })

  it('plain-words texts', () => {
    expect(describeHaltReason(DRIFT)).toMatch(/don.t match.*1 only in Zeus/)
    expect(describeHaltReason('DRIFT_DETECTED:{"exchangeOnly":2,"dbOnly":0,"sizeMismatch":1}')).toMatch(/2 only on the exchange, 1 with a different size/)
    expect(describeHaltReason(null)).toMatch(/safety check/i)
    expect(describeResumeResult({ ok: false, reason: 'drift', diff: { dbOnly: [{ symbol: 'BTCUSDT', side: 'SHORT' }], exchangeOnly: [], sizeMismatch: [] } }))
      .toMatch(/BTCUSDT SHORT only in Zeus/)
    expect(describeResumeResult({ ok: false, reason: 'no_signal' })).toMatch(/did not answer/i)
    expect(describeResumeResult({ ok: false, reason: 'too_soon' })).toMatch(/wait/i)
  })
})
