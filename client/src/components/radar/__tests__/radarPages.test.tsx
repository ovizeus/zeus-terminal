import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import { radarPage, perPageFor, MarketRadar, PAGE_MS } from '../MarketRadar'
import { useMarketRadarStore } from '../../../stores/marketRadarStore'

// [b505] Varianta B (aleasa de operator): in loc de banda care curge (JS, cadru cu cadru, sacada cand
// telefonul e ocupat), cate N monede stau pe loc si la cateva secunde vin urmatoarele N. Toate trec.
const ev = (i: number) => ({ ts: 1000 + i, symbol: 'C' + i + 'USDT', category: 'spike24h', changePct: i } as any)

describe('radarPage / perPageFor', () => {
  it('imparte in pagini si se intoarce la inceput', () => {
    const list = [0, 1, 2, 3, 4, 5, 6].map(ev)
    expect(radarPage(list, 0, 3).map((e) => e.symbol)).toEqual(['C0USDT', 'C1USDT', 'C2USDT'])
    expect(radarPage(list, 1, 3).map((e) => e.symbol)).toEqual(['C3USDT', 'C4USDT', 'C5USDT'])
    expect(radarPage(list, 2, 3).map((e) => e.symbol)).toEqual(['C6USDT'])
    expect(radarPage(list, 3, 3).map((e) => e.symbol)).toEqual(['C0USDT', 'C1USDT', 'C2USDT'])
    expect(radarPage([], 5, 3)).toEqual([])
  })
  it('cate incap dupa latime (telefon 2, simbolul intreg)', () => {
    expect(perPageFor(357)).toBe(2)
    expect(perPageFor(900)).toBeGreaterThan(4)
    expect(perPageFor(0)).toBe(2)
  })
})

describe('MarketRadar pagini', () => {
  afterEach(() => { vi.useRealTimers() })
  it('nu mai are banda care curge si trece la pagina urmatoare', () => {
    vi.useFakeTimers()
    useMarketRadarStore.setState({ green: [0, 1, 2, 3, 4, 5].map(ev), red: [], lastEventTs: Date.now() } as any)
    const { container } = render(<MarketRadar />)
    expect(container.querySelector('.mr-track')).toBeNull()
    const syms = () => [...container.querySelectorAll('.mr-band--green .mr-pill-sym')].map((n) => n.textContent)
    const first = syms()
    expect(first.length).toBeGreaterThan(0)
    act(() => { vi.advanceTimersByTime(PAGE_MS + 50) })
    expect(syms()).not.toEqual(first)
  })
})
