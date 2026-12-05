import { describe, it, expect } from 'vitest'
import { ptrStartAllowed, ptrVisual, PTR_BLOCK_SEL } from '../pullToRefresh'

// [b502] Refresh ca la Bybit: tragi in jos de ORIUNDE cand esti sus de tot (inainte doar din primii
// 120 px = trebuia atins headerul). In loc de „ZEUS REFRESHING" apare stema care se invarte.
const base = { fingers: 1, clientY: 600, scrollTop: 0, msSinceScroll: 2000, insideScrollable: false }

describe('ptrStartAllowed', () => {
  it('porneste de oriunde pe ecran cand esti sus de tot (nu doar din header)', () => {
    expect(ptrStartAllowed({ ...base, clientY: 600 })).toBe(true)
    expect(ptrStartAllowed({ ...base, clientY: 40 })).toBe(true)
  })
  it('nu porneste daca pagina nu e sus, daca inca deruleaza, cu 2 degete sau intr-o zona care deruleaza singura', () => {
    expect(ptrStartAllowed({ ...base, scrollTop: 5 })).toBe(false)
    expect(ptrStartAllowed({ ...base, msSinceScroll: 100 })).toBe(false)
    expect(ptrStartAllowed({ ...base, fingers: 2 })).toBe(false)
    expect(ptrStartAllowed({ ...base, insideScrollable: true })).toBe(false)
  })
  it('chartul, campurile si ferestrele raman blocate (tragerea pe chart muta chartul)', () => {
    for (const s of ['.chart-section', '#mc', 'input', 'select', '.modal']) expect(PTR_BLOCK_SEL).toContain(s)
  })
})

describe('ptrVisual', () => {
  it('stema creste si se roteste cu tragerea, pana la o tura la prag', () => {
    expect(ptrVisual(0)).toEqual({ rotate: 0, scale: 0.55, opacity: 0.35 })
    expect(ptrVisual(0.5).rotate).toBe(180)
    expect(ptrVisual(1)).toEqual({ rotate: 360, scale: 1, opacity: 1 })
    expect(ptrVisual(3)).toEqual({ rotate: 360, scale: 1, opacity: 1 })
  })
})

// [b503] Tragerea pornita de pe o bulina din TOP 300 lasa sa treaca atingerea → chartul trecea pe
// ALGO si ICHNOS scria „no data for ALGO". Dupa o tragere, atingerea care urmeaza se inghite.
import { ptrSwallowClick, PTR_CLICK_GUARD_MS } from '../pullToRefresh'
describe('ptrSwallowClick', () => {
  it('inghite atingerea imediat dupa o tragere, nu si mai tarziu', () => {
    expect(ptrSwallowClick(1000, 1000 + 100)).toBe(true)
    expect(ptrSwallowClick(1000, 1000 + PTR_CLICK_GUARD_MS + 1)).toBe(false)
    expect(ptrSwallowClick(0, 5000)).toBe(false)
  })
})
