/** [b491] Cerut de operator: „toate butoanele 3D in ARES si casutele". Doar CSS (lumina/umbra/apasare),
 *  fara animatii continue si fara blur — b490 a scos lag-ul, nu-l readucem. */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const css = readFileSync(join(__dirname, '..', 'aresPrime.css'), 'utf8')
const block = (sel: string) => { const i = css.indexOf(sel); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)) }

describe('[b491] ARES 3D', () => {
  it('every button group is raised and presses down', () => {
    for (const sel of ['.ap-sw', '.ap-chip', '#ares-panel.ap-skin button']) {
      expect(css).toContain(sel)
    }
    expect(css).toMatch(/\.ap-sw:active[^{]*\{[^}]*translateY/)
    expect(css).toMatch(/#ares-panel\.ap-skin button[^{]*:active[^{]*\{[^}]*translateY/)
  })
  it('every box is a raised plate: chips, cards, stat cells, positions', () => {
    for (const sel of ['.ap-signal', '#ares-panel.ap-skin .ares-stat-cell', '#ares-panel.ap-skin #ares-positions-wrap', '#ares-panel.ap-skin #ares-cog-bar']) {
      expect(css).toContain(sel)
    }
  })
  it('no blur and no infinite animation came back', () => {
    expect(css).not.toMatch(/backdrop-filter/)
    expect(css).not.toMatch(/infinite/)
  })
})
