import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, fireEvent, waitFor } from '@testing-library/react'
import { GridBotPanel } from '../GridBotPanel'

// [b530] operatorul: dupa o simulare nu mai putea inchide rezultatul → buton „Close simulation".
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

describe('GridBotPanel — Close simulation', () => {
  it('butonul inchide rezultatul simularii', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((async () => new Response(JSON.stringify(result), { status: 200 })) as any)
    const { getByText, container } = render(<GridBotPanel />)
    expect(container.textContent).not.toMatch(/Close simulation/)
    fireEvent.click(getByText('Run simulation'))
    await waitFor(() => expect(container.querySelector('.zg-res')).toBeTruthy())
    fireEvent.click(getByText('Close simulation'))
    expect(container.querySelector('.zg-res')).toBeNull()
    expect(container.textContent).not.toContain('+21.20 USDT')
  })
})
