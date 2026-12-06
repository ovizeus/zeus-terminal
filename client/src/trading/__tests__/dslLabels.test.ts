import { describe, it, expect } from 'vitest'
import { layoutLabels, layoutDslLevelLabels, LANE } from '../dslLabels'

// [b519] Banda DSL (PL / ODSL / PR / IV): etichetele nu se mai calca si nu ies din card.
describe('layoutLabels', () => {
  it('etichete departe una de alta raman pe acelasi rand, centrate pe linia lor', () => {
    const r = layoutLabels([{ x: 100, w: 60, side: 'top' }, { x: 300, w: 60, side: 'top' }], 400)
    expect(r.items.map((i) => i.lane)).toEqual([0, 0])
    expect(r.items.map((i) => i.left)).toEqual([70, 270])
    expect(r.lanes).toEqual({ top: 1, bot: 0 })
  })
  it('PR si IV apropiate: a doua urca pe randul urmator', () => {
    const r = layoutLabels([{ x: 200, w: 90, side: 'top' }, { x: 215, w: 90, side: 'top' }], 400)
    expect(r.items.map((i) => i.lane)).toEqual([0, 1])
    expect(r.lanes.top).toBe(2)
  })
  it('la margine eticheta intra in card (nu iese in stanga/dreapta)', () => {
    const r = layoutLabels([{ x: 2, w: 70, side: 'bot' }, { x: 398, w: 70, side: 'bot' }], 400)
    expect(r.items[0].left).toBe(0)
    expect(r.items[1].left).toBe(330)
  })
  it('sus si jos sunt separate: o eticheta jos nu impinge una de sus', () => {
    const r = layoutLabels([{ x: 100, w: 80, side: 'top' }, { x: 100, w: 80, side: 'bot' }], 400)
    expect(r.items.map((i) => i.lane)).toEqual([0, 0])
    expect(r.lanes).toEqual({ top: 1, bot: 1 })
  })
  it('ordinea de intrare se pastreaza in rezultat (indiferent de pozitie)', () => {
    const r = layoutLabels([{ x: 300, w: 50, side: 'top' }, { x: 50, w: 50, side: 'top' }], 400)
    expect(r.items[0].left).toBe(275)
    expect(r.items[1].left).toBe(25)
  })
})

describe('layoutDslLevelLabels (pe DOM)', () => {
  function build(xs: [number, 'top' | 'bot'][], width: number, labelW: number) {
    const root = document.createElement('div')
    const wrap = document.createElement('div')
    wrap.setAttribute('data-dsl-lvl', '')
    Object.defineProperty(wrap, 'clientWidth', { value: width })
    const bar = document.createElement('div'); bar.className = 'dsl-lvl-bar'; wrap.appendChild(bar)
    for (const [x, side] of xs) {
      const l = document.createElement('div')
      l.setAttribute('data-lbl', ''); l.dataset.x = String(x); l.dataset.side = side
      Object.defineProperty(l, 'offsetWidth', { value: labelW })
      wrap.appendChild(l)
    }
    root.appendChild(wrap)
    return { root, wrap }
  }
  it('aseaza etichetele in pixeli, pe randuri, si face loc deasupra/dedesubt cat trebuie', () => {
    const { root, wrap } = build([[50, 'top'], [53, 'top'], [0, 'bot']], 400, 80)
    layoutDslLevelLabels(root)
    const L = wrap.querySelectorAll<HTMLElement>('[data-lbl]')
    expect(L[0].style.left).toBe('160px')
    expect(L[1].style.left).toBe('172px')
    expect(L[2].style.left).toBe('0px')
    expect(L[0].style.transform).toBe('none')
    expect(wrap.style.paddingTop).toBe(2 * LANE + 'px')
    expect(wrap.style.paddingBottom).toBe(LANE + 'px')
    // randul 1 e mai sus decat randul 0
    expect(parseFloat(L[1].style.top)).toBeLessThan(parseFloat(L[0].style.top))
  })
  it('fara latime masurata (ascuns) nu strica nimic', () => {
    const { root, wrap } = build([[50, 'top']], 0, 80)
    layoutDslLevelLabels(root)
    expect((wrap.querySelector('[data-lbl]') as HTMLElement).style.left).toBe('')
  })
})
