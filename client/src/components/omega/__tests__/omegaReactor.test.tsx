/**
 * [b525] Reactorul Ω — orbul nou din OMEGA (cerut de operator, varianta A).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { readFileSync } from 'fs'
import { join } from 'path'
import { omegaOutline, ringOpacity, beadSpeed, THREE_SRC } from '../omegaReactor'

describe('reactor — partile pure', () => {
  it('conturul Ω e inchis, fara NaN si simetric fata de axa verticala', () => {
    const pts = omegaOutline()
    expect(pts.length).toBeGreaterThan(60)
    for (const [x, y] of pts) { expect(Number.isFinite(x)).toBe(true); expect(Number.isFinite(y)).toBe(true) }
    const key = (x: number, y: number) => `${x.toFixed(3)}|${y.toFixed(3)}`
    const set = new Set(pts.map(([x, y]) => key(x, y)))
    for (const [x, y] of pts) expect(set.has(key(-x === 0 ? 0 : -x, y))).toBe(true)
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(2)   // picioarele ies in afara arcului
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(2)
  })
  it('[b526] fara BTC/ETH pe orbita (cerut de operator) si mai usor pe telefon', () => {
    const src = readFileSync(join(__dirname, '../omegaReactor.ts'), 'utf8')
    expect(src).not.toMatch(/_coinTexture|mkSat|setSats/)
    expect(src).toMatch(/Math\.min\(window\.devicePixelRatio \|\| 1, 1\.5\)/)
    const orb = readFileSync(join(__dirname, '../TheOrb.tsx'), 'utf8')
    expect(orb).not.toMatch(/BTCUSDT|ETHUSDT|useMarketStore/)
  })
  it('inelele: mai aprinse cu intensitate mai mare, mereu intre 0,12 si 0,95', () => {
    for (let i = 0; i < 5; i++) for (const t of [0, 1.3, 7.9]) {
      const lo = ringOpacity(0, i, t), hi = ringOpacity(1, i, t)
      expect(hi).toBeGreaterThan(lo)
      expect(lo).toBeGreaterThanOrEqual(0.12); expect(hi).toBeLessThanOrEqual(0.95)
    }
  })
  it('[b528] bilele albe merg incet (sacadau): sub 0,4 rad/s, toate', () => {
    for (let i = 0; i < 5; i++) { expect(beadSpeed(i)).toBeGreaterThan(0.1); expect(beadSpeed(i)).toBeLessThan(0.4) }
    const src = readFileSync(join(__dirname, '../omegaReactor.ts'), 'utf8')
    expect(src).toMatch(/const a = t \* beadSpeed\(i\) \+ R\.phase/)
  })
  it('foloseste three.js-ul deja servit (robotul), nu o dependinta noua', () => {
    expect(THREE_SRC).toBe('/assets/landing/three-r128.min.js')
  })
})

describe('TheOrb — cadru', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.resetModules() })
  it('fara WebGL / three → ramane orbul vechi, cu starea jos', async () => {
    vi.doMock('../omegaReactor', async (orig) => ({ ...(await orig<object>()), loadThree: () => Promise.reject(new Error('no')) }))
    vi.doMock('../TheOrbFluid', () => ({ TheOrbFluid: () => <div data-testid="fluid" /> }))
    const { TheOrb } = await import('../TheOrb')
    render(<TheOrb mood="FOCUSED" intensity={0.5} pulseKey={1} />)
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(screen.getByTestId('fluid')).toBeTruthy()
  })
  it('cu three → canvasul reactorului si starea scrisa jos', async () => {
    vi.doMock('../omegaReactor', async (orig) => ({
      ...(await orig<object>()),
      loadThree: () => Promise.resolve({}),
      startReactor: () => ({ setMood() {}, setIntensity() {}, pulse() {}, setActive() {}, resize() {}, stop() {} }),
    }))
    const { TheOrb } = await import('../TheOrb')
    const { container } = render(<TheOrb mood="FOCUSED" intensity={0.5} pulseKey={1} />)
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(container.querySelector('[data-orb="reactor"] canvas')).toBeTruthy()
    expect(screen.getByText('FOCUSED')).toBeTruthy()
  })
  it('se opreste cand nu e pe ecran sau aplicatia e in fundal (sursa)', () => {
    const src = readFileSync(join(__dirname, '../TheOrb.tsx'), 'utf8')
    expect(src).toMatch(/IntersectionObserver/)
    expect(src).toMatch(/visibilitychange/)
    expect(src).not.toMatch(/prefers-reduced-motion/) // operatorul are reduce-motion pornit (b513)
  })
})
