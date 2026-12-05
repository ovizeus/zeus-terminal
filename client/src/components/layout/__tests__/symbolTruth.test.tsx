import { describe, it, expect, beforeEach } from 'vitest'
import { render, act } from '@testing-library/react'
import WatchlistBar from '../WatchlistBar'
import { useMarketStore } from '../../../stores'

// [b504] Titlul chartului si cardul luminat citeau moneda din store-ul React, initializat din
// localStorage INAINTE de cheile pe cont → aratau BTC, desi chartul, ICHNOS si restul aplicatiei
// erau pe ALGO (w.S.symbol). Acum store-ul urmeaza moneda reala: la pornire si la orice schimbare.
const w = window as any

describe('moneda afisata = moneda reala (w.S.symbol)', () => {
  beforeEach(() => {
    w.S = { symbol: 'ALGOUSDT' }
    useMarketStore.getState().patch({ symbol: 'BTCUSDT' })
  })

  it('la pornire, store-ul ia moneda reala', () => {
    render(<WatchlistBar />)
    expect(useMarketStore.getState().market.symbol).toBe('ALGOUSDT')
  })

  it('cand setSymbol schimba moneda, store-ul o urmeaza', () => {
    render(<WatchlistBar />)
    act(() => { w.S.symbol = 'ETHUSDT'; window.dispatchEvent(new CustomEvent('zeus:symbolChanged', { detail: { sym: 'ETHUSDT' } })) })
    expect(useMarketStore.getState().market.symbol).toBe('ETHUSDT')
  })

  it('setSymbol anunta schimbarea (zeus:symbolChanged)', async () => {
    const fs = await import('node:fs')
    const src = fs.readFileSync('/opt/zeus-terminal/client/src/data/marketDataWS.ts', 'utf8')
    const i = src.indexOf('export function setSymbol')
    expect(src.slice(i, i + 3000)).toContain("'zeus:symbolChanged'")
  })
})
