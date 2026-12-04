import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// [b476] BYOI la vedere pe randul de sus: lista de indicatori (☰) → BYOI → moneda (cerut de operator).
describe('BYOI placement in the chart toolbar', () => {
  const tsx = readFileSync(resolve(__dirname, '../ChartControls.tsx'), 'utf8')
  const css = readFileSync(resolve(__dirname, '../../../styles/chartToolbar.css'), 'utf8')
  it('BYOI sits in its own tray right after the indicators button and before the symbol', () => {
    const ind = tsx.indexOf('title="Add Indicator"')
    const byoi = tsx.indexOf('id="byoiToggleBtn"')
    const sym = tsx.indexOf('className="zt-seg zt-sym"')
    expect(ind).toBeGreaterThan(0)
    expect(byoi).toBeGreaterThan(ind)
    expect(sym).toBeGreaterThan(byoi)
    expect(tsx.match(/id="byoiToggleBtn"/g)).toHaveLength(1)
    expect(tsx.slice(tsx.indexOf('className="zt-seg zt-xb"'), tsx.indexOf('className="zt-seg zt-sess"'))).not.toContain('byoiToggleBtn')
  })
  it('the tray order puts BYOI between the tools and the symbol', () => {
    const ord = (k: string) => Number((css.match(new RegExp('\\.ctrls\\.zt-tb \\.' + k + ' \\{ order: (\\d+)')) || [])[1])
    expect(ord('zt-tools')).toBeLessThan(ord('zt-byoi'))
    expect(ord('zt-byoi')).toBeLessThan(ord('zt-sym'))
  })
})
