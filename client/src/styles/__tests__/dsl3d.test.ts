import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

// [b519] DSL in 3D: doar forma, legata de #dslZone; fara animatii noi; importat in App.
const css = readFileSync(join(__dirname, '../dsl3d.css'), 'utf8')
const app = readFileSync(join(__dirname, '../../App.tsx'), 'utf8')
describe('dsl3d.css', () => {
  it('e importat dupa celelalte stiluri 3D', () => {
    expect(app.indexOf("import './styles/dsl3d.css'")).toBeGreaterThan(app.indexOf("import './styles/buttons3d.css'"))
  })
  it('fiecare regula e sub #dslZone (nu atinge alte panouri)', () => {
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').match(/[^{}]+(?=\{)/g)!.map((s) => s.trim()).filter(Boolean)
    for (const group of selectors) for (const sel of group.split(',')) expect(sel.trim().startsWith('#dslZone')).toBe(true)
  })
  it('cardurile, butoanele si benzile au volum; fara animatii', () => {
    expect(css).toMatch(/#dslZone \.dsl-pos-card \{/)
    expect(css).toMatch(/#dslZone button:active:not\(:disabled\)/)
    expect(css).toMatch(/#dslZone \.dsl-lvl-bar/)
    expect(css).not.toMatch(/animation|@keyframes|blur\(/)
  })
})
