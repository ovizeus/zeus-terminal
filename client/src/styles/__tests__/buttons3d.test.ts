import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'

// [b498] Butoanele din AT, Manual, LIQ MAP si butoanele Back primesc volum 3D (ca radarul la b476).
// Doar forma: culorile raman. Testul verifica cablarea (fisierul e incarcat, selectorii exista),
// nu aspectul — aspectul se verifica pe captura.
const ROOT = '/opt/zeus-terminal/client/src/'
const read = (p: string) => readFileSync(ROOT + p, 'utf8')

describe('b498 butoane 3D', () => {
  it('fisierul de stil exista si e incarcat de App', () => {
    expect(existsSync(ROOT + 'styles/buttons3d.css')).toBe(true)
    expect(read('App.tsx')).toMatch(/import '\.\/styles\/buttons3d\.css'/)
  })

  it('acopera AT (panou + setari), Manual, LIQ MAP si Back', () => {
    const css = read('styles/buttons3d.css')
    for (const sel of ['#atPanel button', '#matcfg button', '#panelDemo button', '.zlq button', '.zpv-back', '.z3d-back']) {
      expect(css).toContain(sel)
    }
  })

  it('nu schimba culorile: fara color / border-color / background-color in stil', () => {
    const css = read('styles/buttons3d.css').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).not.toMatch(/(^|[;{\s])color\s*:/)
    expect(css).not.toMatch(/border-color\s*:/)
    expect(css).not.toMatch(/background-color\s*:/)
    expect(css).not.toMatch(/[;{\s]background\s*:/)
  })

  it('butoanele Back din Exchanges si Alerts poarta clasa z3d-back', () => {
    expect(read('components/multiexchange/ExchangeDetail.tsx')).toMatch(/className="[^"]*z3d-back/)
    expect(read('components/modals/AlertsModal.tsx')).toMatch(/className="[^"]*z3d-back/)
    expect(read('components/admin/AdminHeader.tsx')).toMatch(/className="[^"]*z3d-back/)
  })

  it('apasarea nu misca un buton dezactivat', () => {
    const css = read('styles/buttons3d.css')
    expect(css).toMatch(/:active:not\(:disabled\)/)
  })
})

describe('b499 toate butoanele din panouri si ferestre', () => {
  const css = read('styles/buttons3d.css')
  const b499 = css.slice(css.indexOf('b499'))
  it('acopera panourile, paginile si ferestrele; lasa chartul si ARES', () => {
    expect(b499).toContain('.zr-panel:not(.zr-panel--chart)')
    expect(b499).toContain('.zpv-content')
    expect(b499).toContain('.mover .modal')
    expect(b499).toContain('#ares-panel button')
    expect(b499).toContain(':not(.ap-sw)')
  })
  it('regula larga nu atinge fundalul deloc (culorile si gradientii proprii raman)', () => {
    const rules = b499.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(rules).not.toMatch(/background/)
    expect(rules).not.toMatch(/!important/)
  })
})

describe('b501 cardurile de sub header in 3D', () => {
  it('fisierul e incarcat si tinteste #wlBar (ca sa bata main.css)', () => {
    expect(read('App.tsx')).toMatch(/import '\.\/styles\/watchlist3d\.css'/)
    const css = read('styles/watchlist3d.css')
    expect(css).toContain('#wlBar .wl-item')
    expect(css).toContain('#wlBar .wl-item.act')
  })
  it('nu schimba culorile textului (simbol / pret / variatie)', () => {
    const css = read('styles/watchlist3d.css').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).not.toMatch(/\.wl-(sym|price|chg)[^{]*\{[^}]*(^|[;{\s])color\s*:/m)
  })
})
