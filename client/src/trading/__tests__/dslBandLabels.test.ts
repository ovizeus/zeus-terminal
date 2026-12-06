import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderDSLWidget } from '../dsl'
import { DSL } from '../../core/config'

// [b519] Banda DSL: etichetele (PL / ODSL / PR / IV) stau ca frati ai benzii, cu data-x/data-side,
// ca sa le aseze dslLabels pe randuri; liniile nu mai au text in ele.
const w = globalThis as any
describe('banda DSL — etichetele', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="dslPositionCards"></div>'
    DSL.enabled = true; DSL.positions = {}; w.allPrices = { DOGEUSDT: 0.04681 }; w.wlPrices = {}
  })
  afterEach(() => { document.body.innerHTML = ''; DSL.positions = {}; delete w.allPrices; delete w.wlPrices })

  it('DSL activ: PL jos, ODSL/PR/IV sus, cu pozitie; nicio eticheta in interiorul benzii', () => {
    const pos = { id: 'D1', sym: 'DOGEUSDT', side: 'LONG', entry: 0.04652, size: 400, lev: 10, mode: 'demo', autoTrade: true, sl: 0.04655, tp: 0.04747 }
    DSL.positions['D1'] = { active: true, pivotLeft: 0.04655, pivotRight: 0.047, impulseVal: 0.04707, log: [] } as any
    renderDSLWidget([pos] as any)
    const c = document.getElementById('dslPositionCards')!
    const wrap = c.querySelector('[data-dsl-lvl]')!
    expect(wrap).toBeTruthy()
    const L = Array.from(wrap.querySelectorAll<HTMLElement>(':scope > [data-lbl]'))
    const by = (t: string) => L.find((l) => (l.textContent || '').startsWith(t))!
    expect(by('PL').dataset.side).toBe('bot')
    expect(by('ODSL').dataset.side).toBe('top')
    expect(by('PR').dataset.side).toBe('top')
    expect(by('IV').dataset.side).toBe('top')
    expect(by('PR').textContent).toMatch(/\$0\.047/)
    expect(Number(by('IV').dataset.x)).toBeGreaterThan(Number(by('PR').dataset.x))
    expect(wrap.querySelector('.dsl-lvl-bar')!.textContent!.trim()).toBe('')
    // [b520] fara tranzitie pe eticheta: cardul se reface la fiecare tick si eticheta aluneca din dreapta
    for (const l of L) expect(l.getAttribute('style')).not.toMatch(/transition/)
  })

  it('DSL in asteptare: SL jos si pretul sus', () => {
    const pos = { id: 'B1', sym: 'BTCUSDT', side: 'SHORT', entry: 60000, size: 100, lev: 10, mode: 'demo', autoTrade: true, sl: 61000, tp: 58000 }
    renderDSLWidget([pos] as any)
    const L = Array.from(document.querySelectorAll<HTMLElement>('[data-dsl-lvl] > [data-lbl]'))
    expect(L.map((l) => l.dataset.side).sort()).toEqual(['bot', 'top'])
    expect(L.find((l) => l.dataset.side === 'bot')!.textContent).toMatch(/^SL\$61,?000/)
  })
})
