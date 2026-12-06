/**
 * [b524] Ring5 — tabelul time-stop din umbra (b523) si randul „SL never moved".
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { Ring5Panel } from '../Ring5Panel'

const TS = { checkpoints: [10, 20], '10': { n: 40, cut: 12, winnersCut: 3, realCut: -500, shadowCut: -210, effect: 290 }, '20': { n: 30, cut: 9, winnersCut: 4, realCut: -100, shadowCut: -180.5, effect: -80.5 } }
const MARK = { moved: { n: 70, pnl: 1200 }, notMoved: { n: 25, pnl: -900 }, unknown: { n: 5, pnl: 10 } }
const REPORT = {
  ok: true, days: 7, applyOn: false, thresholds: [],
  total: {
    ring5: { trades: 1, matched: 0, blockEffect: 0, wouldBlock: { n: 0, pnl: 0, winners: 0, losers: 0 }, wouldShrink: { n: 0, pnl: 0 }, boost: { n: 0, pnl: 0 } },
    breakeven: { trades: 1, realPnl: 0 }, timeStop: TS, dslMark: MARK,
  },
  perUser: {},
}

afterEach(() => vi.unstubAllGlobals())

async function show(rep: unknown) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('shadow-report')
    ? { ok: true, status: 200, statusText: 'OK', json: async () => rep }
    : { ok: false, status: 503, statusText: 'Unavailable', json: async () => ({ ok: false }) })))
  render(<Ring5Panel forceExpanded />)
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
}

describe('Ring5 — time-stop din umbra', () => {
  it('un rand pe fiecare prag, cu efectul colorat, si marcajul SL', async () => {
    await show(REPORT)
    const tbl = screen.getByTestId('r5-timestop')
    expect(tbl.textContent).toMatch(/10 min/)
    expect(tbl.textContent).toMatch(/20 min/)
    const plus = screen.getByText('+290.00$'); expect(plus.className).toMatch(/accepted/)
    const minus = screen.getByText('-80.50$'); expect(minus.className).toMatch(/rejected/)
    const mark = screen.getByTestId('r5-slmark').textContent || ''
    expect(mark).toMatch(/never moved.*25.*-900\.00\$/i)
    expect(mark).toMatch(/moved.*70.*\+1200\.00\$/i)
  })
  it('raport vechi fara timeStop → nu arata tabelul si nu crapa', async () => {
    const old = { ...REPORT, total: { ...REPORT.total, timeStop: undefined, dslMark: undefined } }
    await show(old)
    expect(screen.queryByTestId('r5-timestop')).toBeNull()
    expect(screen.getByText('SHADOW — recorded, not applied')).toBeTruthy()
  })
})
