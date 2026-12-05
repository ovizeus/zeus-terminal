import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, act, fireEvent } from '@testing-library/react'
import { MarketRadar, PAGE_MS, FLIP_STAGGER_MS, radarStyleOf } from '../MarketRadar'
import { useMarketRadarStore } from '../../../stores/marketRadarStore'

// [b506] Varianta C (panou de aeroport), pe langa B (pastrata, la cererea lui): sloturi fixe, fiecare
// se rasuceste pe verticala la urmatoarea moneda, unul dupa altul. Butonul din colt trece B ⇄ C.
const ev = (i: number) => ({ ts: 1000 + i, symbol: 'C' + i + 'USDT', category: 'spike24h', changePct: i } as any)
const syms = (c: HTMLElement) => [...c.querySelectorAll('.mr-band--green .mr-pill-sym')].map((n) => n.textContent)

describe('radarStyleOf', () => {
  it('implicit C (flip); B doar daca a fost ales', () => {
    expect(radarStyleOf(null)).toBe('flip')
    expect(radarStyleOf('pages')).toBe('pages')
    expect(radarStyleOf('flip')).toBe('flip')
    expect(radarStyleOf('xyz')).toBe('flip')
  })
})

describe('MarketRadar varianta C', () => {
  beforeEach(() => { localStorage.removeItem('zeus_radar_style') })
  afterEach(() => { vi.useRealTimers() })

  it('sloturile se rasucesc pe rand: primul inainte, al doilea dupa decalaj', () => {
    vi.useFakeTimers()
    useMarketRadarStore.setState({ green: [0, 1, 2, 3, 4, 5].map(ev), red: [], lastEventTs: Date.now() } as any)
    const { container } = render(<MarketRadar />)
    expect(container.querySelector('.mr-band--flip')).toBeTruthy()
    expect(syms(container)).toEqual(['C0', 'C1'])
    act(() => { vi.advanceTimersByTime(PAGE_MS + 5) })
    expect(syms(container)).toEqual(['C2', 'C1'])
    act(() => { vi.advanceTimersByTime(FLIP_STAGGER_MS + 5) })
    expect(syms(container)).toEqual(['C2', 'C3'])
  })

  it('butonul trece la B si alegerea ramane salvata', () => {
    useMarketRadarStore.setState({ green: [0, 1, 2].map(ev), red: [], lastEventTs: Date.now() } as any)
    const { container, getByLabelText } = render(<MarketRadar />)
    fireEvent.click(getByLabelText('Switch radar style'))
    expect(container.querySelector('.mr-band--paged')).toBeTruthy()
    expect(localStorage.getItem('zeus_radar_style')).toBe('pages')
  })
})
