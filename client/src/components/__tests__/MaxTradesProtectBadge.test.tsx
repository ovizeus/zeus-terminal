import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MaxTradesProtectBadge } from '../MaxTradesProtectBadge'
import { useATStore } from '../../stores'

const post = vi.fn().mockResolvedValue({ ok: true })
vi.mock('../../services/api', () => ({ api: { post: (...a: any[]) => post(...a) } }))

const mp = (o: any) => ({ configured: true, maxDay: 10, dailyEntries: 0, active: true, disabledToday: false, atCap: false, blocking: false, ...o })

beforeEach(() => {
  post.mockClear()
  useATStore.setState({ maxDayProtect: null })
})

describe('MaxTradesProtectBadge (T-MAXTRADES)', () => {
  it('renders nothing when not configured', () => {
    useATStore.setState({ maxDayProtect: mp({ configured: false }) })
    const { container } = render(<MaxTradesProtectBadge />)
    expect(container.firstChild).toBeNull()
  })

  it('renders nothing when under cap (not blocking, not disabled)', () => {
    useATStore.setState({ maxDayProtect: mp({ dailyEntries: 4 }) })
    const { container } = render(<MaxTradesProtectBadge />)
    expect(container.firstChild).toBeNull()
  })

  // [2026-11-29] b451, cerut de operator: aspect si text institutional (nu eticheta galbena)
  it('cand blocheaza: titlu clar, cifrele, cand se reia si butonul', () => {
    useATStore.setState({ maxDayProtect: mp({ dailyEntries: 14, atCap: true, blocking: true }) })
    render(<MaxTradesProtectBadge />)
    expect(screen.getByText('Daily trade limit reached')).toBeInTheDocument()
    expect(screen.getByText('14 auto entries today, limit 10. New entries paused until 00:00 UTC.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lift limit for today' })).toBeInTheDocument()
    expect(screen.queryByText(/PROTECT/)).toBeNull()
  })

  it('Disable → POST /api/at/maxday-protect {enabled:false}', () => {
    useATStore.setState({ maxDayProtect: mp({ dailyEntries: 14, atCap: true, blocking: true }) })
    render(<MaxTradesProtectBadge />)
    fireEvent.click(screen.getByRole('button', { name: 'Lift limit for today' }))
    expect(post).toHaveBeenCalledWith('/api/at/maxday-protect', { enabled: false })
  })

  // [MTP-DISMISS 2026-06-08] Operator: once disabled the badge must DISAPPEAR
  // completely — no lingering "OFF / Re-enable" chip on screen.
  it('renders NOTHING when disabledToday (badge gone after Disable)', () => {
    useATStore.setState({ maxDayProtect: mp({ dailyEntries: 14, atCap: true, active: false, disabledToday: true, blocking: false }) })
    const { container } = render(<MaxTradesProtectBadge />)
    expect(container.firstChild).toBeNull()
    expect(screen.queryByText(/OFF until tomorrow/i)).toBeNull()
    expect(screen.queryByText(/Re-enable/i)).toBeNull()
  })
})
