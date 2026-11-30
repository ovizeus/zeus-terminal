import { describe, it, expect } from 'vitest'
import { terminatorBacktest } from '../indicatorCalc'

// [2026-11-30] b462 — regula „aparatului TERMINATOR": mereu in piata, intoarcerea inchide si deschide.
describe('terminatorBacktest', () => {
  const times = [1, 2, 3, 4, 5, 6, 7]
  it('opens on the first flip, flips on each change, nets the cost, ignores the forming bar', () => {
    // trend:            L    L    S(flip) S    L(flip) L    S(forming, ignored)
    const trend = [1, 1, -1, -1, 1, 1, -1] as (1 | -1)[]
    const closes = [100, 101, 100, 90, 95, 99, 50]
    const r = terminatorBacktest(closes, times, trend, { costPct: 0.1 })
    // one closed trade: SHORT 100 -> 95 = +5% - 0.1%
    expect(r.trades).toBe(1)
    expect(r.wins).toBe(1)
    expect(r.netPct).toBeCloseTo(4.9, 6)
    expect(r.winRate).toBe(100)
    // open LONG from 95, last CLOSED bar is 99 (50 is still forming)
    expect(r.openSide).toBe(1)
    expect(r.openPct).toBeCloseTo((99 - 95) / 95 * 100, 6)
    expect(r.fromTime).toBe(3)
    expect(r.toTime).toBe(6)
  })
  it('counts a losing flip as a loss and measures the drawdown', () => {
    const trend = [1, -1, 1, -1, -1] as (1 | -1)[]
    const closes = [100, 100, 110, 99, 99]
    const r = terminatorBacktest(closes, times.slice(0, 5), trend, { costPct: 0 })
    // SHORT 100->110 = -10%, LONG 110->99 = -10%
    expect(r.trades).toBe(2)
    expect(r.losses).toBe(2)
    expect(r.winRate).toBe(0)
    expect(r.maxDdPct).toBeCloseTo(20, 6)
    expect(r.profitFactor).toBe(0)
  })
  it('has no trades before any flip', () => {
    const r = terminatorBacktest([1, 2, 3], [1, 2, 3], [1, 1, 1])
    expect(r.trades).toBe(0)
    expect(r.winRate).toBeNull()
    expect(r.openSide).toBeNull()
  })
})
