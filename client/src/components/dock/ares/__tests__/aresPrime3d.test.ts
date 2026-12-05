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

describe('[b492] ARES fits the page', () => {
  it('the STAGE/OBJECTIVES row has 2 columns (WALLET/SAFETY moved into the image in b489)', () => {
    expect(css).toMatch(/#ares-panel\.ap-skin #ares-meta-row\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\) minmax\(0,\s*1fr\)\s*!important/)
  })
  it('the image never gets taller than the screen (keeps its 2:3 shape, so the buttons stay on their boxes)', () => {
    expect(block('.ap-hero {')).toMatch(/max-width:\s*min\(620px,\s*calc\(\(100svh/)
    expect(block('.ap-hero {')).toMatch(/aspect-ratio:\s*1024 \/ 1536/)
  })
  it('every block under the image has the same width as the image', () => {
    expect(css).toMatch(/--ap-w:/)
    expect(css).toMatch(/#ares-panel\.ap-skin #ares-positions-wrap[^{]*\{[^}]*max-width:\s*var\(--ap-w\)/)
  })
})

describe('[b493] the image fills the screen edge to edge', () => {
  it('no side margins on the ARES containers when opened as a page', () => {
    expect(css).toMatch(/\.zpv-content #ares-strip,\s*\.zpv-content #ares-strip-panel\s*\{[^}]*margin:\s*0 !important/)
    expect(css).toMatch(/#ares-panel\.ap-skin\s*\{[^}]*padding:\s*0 0 16px !important/)
  })
  it('the image is full width (no rounded frame), the boxes below keep an 8px gutter', () => {
    expect(css).toMatch(/#ares-panel\.ap-skin \.ap-hero\s*\{[^}]*max-width:\s*none[^}]*border-radius:\s*0/)
    expect(css).toMatch(/--ap-w:\s*calc\(100% - 16px\)/)
  })
})
