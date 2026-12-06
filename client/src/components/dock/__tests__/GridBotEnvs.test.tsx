import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, fireEvent, waitFor } from '@testing-library/react'
import { GridBotPanel } from '../GridBotPanel'
import { useConfirmDialog } from '../../common/confirmDialog'
import { useGridLock } from '../../../grid/gridLock'
import { stopReasonLabel } from '../../../grid/gridSim'

// [b514] TESTNET / LIVE: alegi mediul; cel indisponibil are lacat si spune de ce; pe bursa
// confirmarea spune ca ordinele sunt REALE; LIVE cere bifa „bani reali".
const base = {
  id: 9, env: 'testnet', symbol: 'BTCUSDT', status: 'running', stopReason: null,
  params: { lower: 95, upper: 105, grids: 10, spacing: 'arithmetic', direction: 'long', investment: 500, leverage: 3, stopLoss: 90, takeProfit: null },
  startPrice: 100, markPrice: 101, levels: [95, 100, 105], qtyPerGrid: 1,
  gridProfit: 1, closePnl: 0, fees: 0.1, unrealized: 0, netPnl: 0.9, netPct: 0.2,
  cycles: 1, buys: 2, sells: 1, position: 0.01, buyOrders: [99], sellOrders: [102],
  createdAt: Date.now() - 3600000, stoppedAt: null, lastCandleTs: Date.now(),
  holding: false, placedOrders: 2, protections: [{ key: 'stopLoss', price: 90 }],
}
type Call = [string, RequestInit | undefined]
function mockServer(state: { bots: any[]; envs: any }) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((async (url: string, init?: RequestInit) => {
    if (url === '/api/grid/bots') return new Response(JSON.stringify({ ok: true, bots: state.bots, fills: [], envs: state.envs }))
    if (url === '/api/grid/bots/start') { const env = JSON.parse(String(init?.body)).env; state.bots = [{ ...base, env }]; return new Response(JSON.stringify({ ok: true })) }
    return new Response('{}', { status: 404 })
  }) as any)
}
const NO_KEY = 'Connect a Binance TESTNET API key in Settings → Exchange to run Zeus Grid on TESTNET.'
const LIVE_OFF = 'Zeus Grid on LIVE is not switched on yet. It opens after the grid is proven on TESTNET.'

beforeEach(() => {
  ;(window as any).S = { symbol: 'BTCUSDT', price: 100 }
  useConfirmDialog.setState({ req: null, _resolve: null } as any)
  useGridLock.setState({ running: [], atDemo: false, atLive: false, aresActive: false, killActive: false })
})
afterEach(() => { vi.restoreAllMocks() })

describe('mediile', () => {
  it('pana raspunde serverul, TESTNET/LIVE sunt inactive (nu „locked" fara motiv)', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((() => new Promise(() => {})) as any)
    const { getByRole } = render(<GridBotPanel />)
    expect((getByRole('button', { name: /TESTNET/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(getByRole('button', { name: /TESTNET/ }).querySelector('[data-testid="env-lock"]')).toBeNull()
  })
  it('TESTNET/LIVE indisponibile: lacat; apasat spune de ce; Start ramane pe DEMO', async () => {
    mockServer({ bots: [], envs: { demo: { ok: true }, testnet: { ok: false, reason: NO_KEY }, live: { ok: false, reason: LIVE_OFF } } })
    const { findByRole, findByText, container } = render(<GridBotPanel />)
    await findByText('Start on DEMO') // incarcat
    const t = await findByRole('button', { name: /TESTNET/ })
    expect(t.querySelector('[data-testid="env-lock"]')).toBeTruthy()
    fireEvent.click(t)
    expect(useConfirmDialog.getState().req!.body).toBe(NO_KEY)
    expect(await findByText('Start on DEMO')).toBeTruthy()
    expect(container.textContent).not.toMatch(/Start on TESTNET/)
  })

  it('TESTNET disponibil: il alegi, confirmarea spune ORDINE REALE, porneste cu env=testnet', async () => {
    const f = mockServer({ bots: [], envs: { demo: { ok: true }, testnet: { ok: true }, live: { ok: false, reason: LIVE_OFF } } })
    const { findByRole, findByText, getByText, container } = render(<GridBotPanel />)
    await findByText('Start on DEMO') // incarcat
    fireEvent.click(await findByRole('button', { name: /TESTNET/ }))
    fireEvent.click(await findByText('Start on TESTNET'))
    expect(container.textContent).toMatch(/real orders on Binance TESTNET/i)
    fireEvent.click(getByText('Start bot'))
    await waitFor(() => expect((f.mock.calls as Call[]).some((c) => c[0] === '/api/grid/bots/start')))
    const start = (f.mock.calls as Call[]).find((c) => c[0] === '/api/grid/bots/start')!
    expect(JSON.parse(String(start[1]!.body)).env).toBe('testnet')
  })

  it('LIVE: Start bot e stins pana bifezi ca sunt bani reali', async () => {
    const f = mockServer({ bots: [], envs: { demo: { ok: true }, testnet: { ok: true }, live: { ok: true } } })
    const { findByRole, findByText, getByText, getByLabelText } = render(<GridBotPanel />)
    await findByText('Start on DEMO') // incarcat
    fireEvent.click(await findByRole('button', { name: /LIVE/ }))
    fireEvent.click(await findByText('Start on LIVE'))
    const go = getByText('Start bot') as HTMLButtonElement
    expect(go.disabled).toBe(true)
    fireEvent.click(getByLabelText(/real money/i))
    expect(go.disabled).toBe(false)
    fireEvent.click(go)
    await waitFor(() => expect((f.mock.calls as Call[]).some((c) => c[0] === '/api/grid/bots/start')))
    const start = (f.mock.calls as Call[]).find((c) => c[0] === '/api/grid/bots/start')!
    expect(JSON.parse(String(start[1]!.body)).env).toBe('live')
  })
})

describe('botul pe bursa', () => {
  it('cardul spune mediul, ordinele de pe Binance si STOP-ul; Stop „keep" explica ca STOP-ul ramane', async () => {
    mockServer({ bots: [base], envs: { demo: { ok: true }, testnet: { ok: true }, live: { ok: false, reason: LIVE_OFF } } })
    const { findByText, container } = render(<GridBotPanel />)
    await waitFor(() => expect(container.querySelector('.zg-bot-live')).toBeTruthy())
    expect(container.textContent).toContain('RUNNING · TESTNET')
    expect(container.textContent).toMatch(/2 orders on Binance/)
    expect(container.textContent).toMatch(/stop-loss 90/i)
    fireEvent.click(await findByText('Stop bot'))
    expect(container.textContent).toMatch(/Cancel orders, keep position/)
  })
  it('motivele noi de oprire', () => {
    expect(stopReasonLabel('closed_on_exchange' as any)).toMatch(/closed on Binance/)
    expect(stopReasonLabel('start_failed' as any)).toMatch(/did not start/)
  })
})
