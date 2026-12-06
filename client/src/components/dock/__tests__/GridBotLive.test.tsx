import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, fireEvent, waitFor } from '@testing-library/react'
import { GridBotPanel } from '../GridBotPanel'

// [b510] Botul pe DEMO: pornire cu confirmare, cardul botului pornit, oprire cu doua variante.
const running = {
  id: 7, env: 'demo', symbol: 'BTCUSDT', status: 'running', stopReason: null,
  params: { lower: 95, upper: 105, grids: 10, spacing: 'arithmetic', direction: 'neutral', investment: 500, leverage: 3, stopLoss: null, takeProfit: null },
  startPrice: 100, markPrice: 101, levels: [95, 100, 105], qtyPerGrid: 1,
  gridProfit: 4.5, closePnl: 0, fees: 0.3, unrealized: -1.2, netPnl: 3, netPct: 0.6,
  cycles: 9, buys: 10, sells: 9, position: 0.01, buyOrders: [99, 98], sellOrders: [102],
  createdAt: Date.now() - 3 * 3600000, stoppedAt: null, lastCandleTs: Date.now() - 60000,
}
const fillsRow = [{ ts: Date.now() - 60000, kind: 'fill', grid: 3, action: 'sell', price: 101, qty: 0.01, pnl: 0.05, fee: 0.0002 }]

type Call = [string, RequestInit | undefined]
function mockServer(state: { bots: any[] }) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((async (url: string, init?: RequestInit) => {
    if (url === '/api/grid/bots') return new Response(JSON.stringify({ ok: true, bots: state.bots, fills: state.bots.length ? fillsRow : [], focusId: state.bots[0]?.id ?? null }))
    if (url === '/api/grid/bots/start') { state.bots = [running]; return new Response(JSON.stringify({ ok: true, bot: running })) }
    if (url === '/api/grid/bots/7/stop') { state.bots = [{ ...running, status: 'stopped', stopReason: JSON.parse(String(init?.body)).mode === 'close' ? 'manual_close' : 'manual_cancel' }]; return new Response(JSON.stringify({ ok: true })) }
    return new Response('{}', { status: 404 })
  }) as any)
}

beforeEach(() => { (window as any).S = { symbol: 'BTCUSDT', price: 100 } })
afterEach(() => { vi.restoreAllMocks() })

describe('botul pe DEMO', () => {
  it('Start cere confirmare, apoi porneste pe DEMO cu setarile din formular', async () => {
    const f = mockServer({ bots: [] })
    const { getByText, findByText, container } = render(<GridBotPanel />)
    fireEvent.click(await findByText('Start on DEMO'))
    expect(container.textContent).toMatch(/Virtual money/i)
    fireEvent.click(getByText('Start bot'))
    await waitFor(() => expect(container.querySelector('.zg-bot-live')).toBeTruthy())
    const start = (f.mock.calls as Call[]).find((c) => c[0] === '/api/grid/bots/start')!
    const body = JSON.parse(String(start[1]!.body))
    expect(body.env).toBe('demo')
    expect(body.lower).toBe(95)
    expect((start[1]!.headers as Record<string, string>)['X-Zeus-Request']).toBe('1')
  })
  it('botul pornit: profit, cicluri, ordinele care asteapta, jurnalul', async () => {
    mockServer({ bots: [running] })
    const { container } = render(<GridBotPanel />)
    await waitFor(() => expect(container.querySelector('.zg-bot-live')).toBeTruthy())
    expect(container.textContent).toContain('RUNNING')
    expect(container.textContent).toContain('+3.00 USDT')
    expect(container.textContent).toMatch(/9\s*cycles/i)
    expect(container.textContent).toMatch(/2 buy · 1 sell/)
    expect(container.querySelectorAll('.zg-fill').length).toBe(1)
    expect(container.textContent).not.toMatch(/runs on the server/i) // [b529] nota scoasa
  })
  it('Stop: alegi „cancel" sau „close"; „close" trimite mode=close', async () => {
    const f = mockServer({ bots: [running] })
    const { findByText, getByText, container } = render(<GridBotPanel />)
    fireEvent.click(await findByText('Stop bot'))
    expect(container.textContent).toMatch(/Cancel orders only/)
    fireEvent.click(getByText('Cancel orders & close position'))
    await waitFor(() => expect(container.textContent).toMatch(/Stopped/))
    const stop = (f.mock.calls as Call[]).find((c) => c[0] === '/api/grid/bots/7/stop')!
    expect(JSON.parse(String(stop[1]!.body)).mode).toBe('close')
  })
})

describe('[b511] Start cu lacat', () => {
  it('AT armat pe DEMO: Start are lacat; apasat explica, fara confirmare de pornire', async () => {
    const { useGridLock } = await import('../../../grid/gridLock')
    useGridLock.setState({ running: [], atDemo: true, atLive: false, aresActive: false, killActive: false })
    mockServer({ bots: [] })
    const { findByText, container } = render(<GridBotPanel />)
    const btn = await findByText('Start on DEMO')
    expect(container.querySelector('[data-testid="grid-start-lock"]')).toBeTruthy()
    fireEvent.click(btn)
    expect(container.textContent).not.toMatch(/Virtual money/)
    const { useConfirmDialog } = await import('../../common/confirmDialog')
    expect(useConfirmDialog.getState().req!.title).toBe('Zeus Grid is locked')
    useGridLock.setState({ atDemo: false })
  })
})

describe('[b513] Start cu lacat cand ARES e pornit (starea ARES vine din aresStore)', () => {
  it('ARES ON: Start are lacat si mesajul spune sa opresti ARES', async () => {
    const { useGridLock } = await import('../../../grid/gridLock')
    const { useAresStore } = await import('../../../stores/aresStore')
    useGridLock.setState({ running: [], atDemo: false, atLive: false, aresActive: false, killActive: false })
    useAresStore.setState({ aresActive: true } as any)
    mockServer({ bots: [] })
    const { findByText, container } = render(<GridBotPanel />)
    const btn = await findByText('Start on DEMO')
    expect(container.querySelector('[data-testid="grid-start-lock"]')).toBeTruthy()
    fireEvent.click(btn)
    const { useConfirmDialog } = await import('../../common/confirmDialog')
    expect(useConfirmDialog.getState().req!.body).toMatch(/Turn ARES OFF/)
    useAresStore.setState({ aresActive: false } as any)
  })
})
