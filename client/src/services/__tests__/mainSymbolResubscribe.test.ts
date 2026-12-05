import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// [b497] Dupa fundal, soclul spre server se reface (forceReconnect), dar abonarea la PRETUL monedei din chart
// nu se mai trimitea: serverul arata „wss clients: 1, subs: 0", aplicatia ramanea pe STALE pana la restart.
const sent: any[] = []
let open = false
const listeners: Array<(m: any) => void> = []
vi.mock('../ws', () => ({
  send: (m: any) => { if (!open) return false; sent.push(m); return true },
  subscribe: (fn: any) => { listeners.push(fn); return () => {} },
}))
import { subscribeSymbol, unsubscribeSymbol, _resetMainForTest } from '../wsMarketBridge'
const reconnect = () => listeners.forEach((fn) => fn({ type: 'reconnect' }))

describe('[b497] abonarea la moneda din chart supravietuieste reconectarii', () => {
  beforeEach(() => { vi.useFakeTimers(); sent.length = 0; open = false; listeners.length = 0; _resetMainForTest() })
  afterEach(() => { vi.useRealTimers() })

  it('la reconectare se retrimite moneda curenta', () => {
    open = true
    subscribeSymbol('btcusdt')
    expect(sent).toEqual([{ type: 'market.subscribe', symbol: 'BTCUSDT', timeframes: undefined }])
    reconnect()
    expect(sent).toHaveLength(2)
    expect(sent[1]).toMatchObject({ type: 'market.subscribe', symbol: 'BTCUSDT' })
  })

  it('dupa schimbarea monedei se retrimite DOAR cea noua', () => {
    open = true
    subscribeSymbol('BTCUSDT'); unsubscribeSymbol('BTCUSDT'); subscribeSymbol('ETHUSDT')
    sent.length = 0
    reconnect()
    expect(sent.map((m) => m.symbol)).toEqual(['ETHUSDT'])
  })

  it('soclul inchis in momentul abonarii → reincearca pana trece', () => {
    subscribeSymbol('SOLUSDT')
    expect(sent).toHaveLength(0)
    vi.advanceTimersByTime(2000)
    open = true
    vi.advanceTimersByTime(1000)
    expect(sent).toHaveLength(1)
    vi.advanceTimersByTime(5000)
    expect(sent).toHaveLength(1)
  })
})
