import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, fireEvent, waitFor } from '@testing-library/react'
import { GridBotPanel } from '../GridBotPanel'

// [b516] „−1373% / year" inducea in eroare (extrapolare pe un an din cateva zile) → arata perioada reala.
const result = {
  ok: true, symbol: 'BTCUSDT', days: 7, interval: '5m', candles: 2016, from: 0, to: 1,
  fees: 1.2, gridProfit: 25.5, closePnl: 0, unrealized: -3.1, netPnl: -21.2, netPct: -4.24, aprPct: -1373,
  cycles: 37, buys: 40, sells: 41, position: 0.01, stopped: null, liquidatedAt: null,
  inRangePct: 88.5, maxDrawdownPct: 2.3, minStepPct: 0.5, netStepPct: 0.46,
  startPrice: 100, endPrice: 101, levels: [95, 100, 105], qtyPerGrid: 1,
  liquidation: { down: 61.2, up: null }, makerFee: 0.0002, takerFee: 0.0005,
  equity: [[0, 500], [1, 479]], price: [[0, 100, 101, 99], [1, 101, 102, 100]],
}
afterEach(() => vi.restoreAllMocks())

describe('rezultatul simulatorului', () => {
  it('nu mai arata „/ year"; arata perioada testata', async () => {
    ;(window as any).S = { symbol: 'BTCUSDT', price: 100 }
    vi.spyOn(globalThis, 'fetch').mockImplementation((async () => new Response(JSON.stringify(result), { status: 200 })) as any)
    const { getByText, container } = render(<GridBotPanel />)
    fireEvent.click(getByText('Run simulation'))
    await waitFor(() => expect(container.querySelector('.zg-hero-r')).toBeTruthy())
    const hero = container.querySelector('.zg-hero-r')!.textContent || ''
    expect(hero).not.toMatch(/year|1373/i)
    expect(hero).toMatch(/in 7 days/)
  })
})
