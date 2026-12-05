import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, fireEvent, waitFor } from '@testing-library/react'
import { GridBotPanel } from '../GridBotPanel'
import { ZeusDock } from '../../layout/ZeusDock'
import { useAuthStore } from '../../../stores'

// [b508] ZEUS GRID — panoul: simulatorul trimite cererea cu antetul CSRF si arata rezultatul;
// pictograma sta imediat dupa AutoTrade; viewerul BETA o vede cu lacat.
const result = {
  ok: true, symbol: 'BTCUSDT', days: 7, interval: '5m', candles: 2016, from: 0, to: 1,
  fees: 1.2, gridProfit: 25.5, closePnl: 0, unrealized: -3.1, netPnl: 21.2, netPct: 4.24, aprPct: 221,
  cycles: 37, buys: 40, sells: 41, position: 0.01, stopped: null, liquidatedAt: null,
  inRangePct: 88.5, maxDrawdownPct: 2.3, minStepPct: 0.5, netStepPct: 0.46,
  startPrice: 100, endPrice: 101, levels: [95, 100, 105], qtyPerGrid: 1,
  liquidation: { down: 61.2, up: null }, makerFee: 0.0002, takerFee: 0.0005,
  equity: [[0, 500], [1, 521]], price: [[0, 100, 101, 99], [1, 101, 102, 100]],
}

beforeEach(() => { (window as any).S = { symbol: 'BTCUSDT', price: 100 } })
afterEach(() => { vi.restoreAllMocks() })

describe('GridBotPanel', () => {
  it('ruleaza simularea si arata profitul, ciclurile si lichidarea', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation((async () => new Response(JSON.stringify(result), { status: 200 })) as any)
    const { getByText, container } = render(<GridBotPanel />)
    expect(container.textContent).toMatch(/places no orders/i)
    fireEvent.click(getByText('Run simulation'))
    await waitFor(() => expect(container.textContent).toContain('+21.20 USDT'))
    const [url, init] = (f.mock.calls as [string, RequestInit][]).find((c) => c[0] === '/api/grid/simulate')!
    expect(url).toBe('/api/grid/simulate')
    expect((init.headers as Record<string, string>)['X-Zeus-Request']).toBe('1')
    expect(container.textContent).toContain('37')
    expect(container.textContent).toMatch(/61\.2/)
    expect(container.querySelector('svg.zg-chart')).toBeTruthy()
  })
  it('fara interval: cere intervalul, fara cerere la server', () => {
    ;(window as any).S = { symbol: 'BTCUSDT' }
    const f = vi.spyOn(globalThis, 'fetch')
    const { getByText, container } = render(<GridBotPanel />)
    fireEvent.click(getByText('Run simulation'))
    expect(container.textContent).toMatch(/Set the price range first/)
    expect((f.mock.calls as [string][]).some((c) => c[0] === '/api/grid/simulate')).toBe(false)
  })
  it('eroarea serverului apare in clar', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((async () => new Response(JSON.stringify({ ok: false, error: 'Upper price must be above lower price' }), { status: 400 })) as any)
    const { getByText, container } = render(<GridBotPanel />)
    fireEvent.click(getByText('Run simulation'))
    await waitFor(() => expect(container.textContent).toContain('Upper price must be above lower price'))
  })
})

describe('pictograma ZEUS GRID', () => {
  it('sta imediat dupa AutoTrade; viewerul o vede cu lacat', () => {
    useAuthStore.setState({ authenticated: true, userId: '1', role: 'admin', accessLevel: 'full', accessKnown: true, loading: false } as any)
    const { container } = render(<ZeusDock active={null} onDockClick={() => {}} />)
    const ids = [...container.querySelectorAll('[data-dock]')].map((n) => n.getAttribute('data-dock'))
    expect(ids[ids.indexOf('autotrade') + 1]).toBe('grid')
    useAuthStore.setState({ accessLevel: 'viewer', role: 'user' } as any)
    const v = render(<ZeusDock active={null} onDockClick={() => {}} />)
    expect(v.container.querySelector('[data-dock="grid"]')!.classList.contains('zd-locked')).toBe(true)
  })
})
