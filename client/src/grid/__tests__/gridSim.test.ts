import { describe, it, expect } from 'vitest'
import { buildLevels, stepRange, chartPaths, stoppedLabel, fmtUsdt, defaultsFor } from '../gridSim'

// [b508] ZEUS GRID — calculele din panou (aceleasi formule ca motorul de pe server).
describe('buildLevels / stepRange', () => {
  it('aritmetic: castigul pe treapta scade spre varf; dupa comision', () => {
    expect(buildLevels(90, 110, 4, 'arithmetic')).toEqual([90, 95, 100, 105, 110])
    const r = stepRange({ lower: 90, upper: 110, grids: 4, spacing: 'arithmetic' }, 0.0002)!
    expect(r.max).toBeCloseTo((5 / 90) * 100 - 0.04, 6)
    expect(r.min).toBeCloseTo((5 / 105) * 100 - 0.04, 6)
  })
  it('geometric: acelasi procent pe fiecare treapta', () => {
    const r = stepRange({ lower: 100, upper: 400, grids: 2, spacing: 'geometric' }, 0)!
    expect(r.min).toBeCloseTo(100, 6)
    expect(r.max).toBeCloseTo(100, 6)
  })
  it('date incomplete → null', () => {
    expect(stepRange({ lower: 0, upper: 110, grids: 4, spacing: 'arithmetic' }, 0)).toBeNull()
    expect(stepRange({ lower: 120, upper: 110, grids: 4, spacing: 'arithmetic' }, 0)).toBeNull()
    expect(stepRange({ lower: 90, upper: 110, grids: 1, spacing: 'arithmetic' }, 0)).toBeNull()
  })
})

describe('chartPaths', () => {
  it('pretul si nivelurile in aceeasi scara; nivelurile intre 0 si inaltime', () => {
    const price: [number, number, number, number][] = [[0, 100, 101, 99], [1, 104, 105, 103], [2, 96, 97, 95]]
    const c = chartPaths(price, [95, 100, 105], [[0, 1000], [1, 1010], [2, 990]], 300, 120)
    expect(c.price.startsWith('M')).toBe(true)
    expect(c.levels).toHaveLength(3)
    for (const y of c.levels) { expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(120) }
    expect(c.levels[0]).toBeGreaterThan(c.levels[2]) // pretul mai mic e mai jos
    expect(c.equity.startsWith('M')).toBe(true)
  })
})

describe('texte', () => {
  it('motivul opririi in cuvinte', () => {
    expect(stoppedLabel(null)).toBe('Ran to the end')
    expect(stoppedLabel('stop_loss')).toMatch(/stop-loss/i)
    expect(stoppedLabel('take_profit')).toMatch(/take-profit/i)
    expect(stoppedLabel('liquidated')).toMatch(/liquidated/i)
  })
  it('suma cu semn', () => {
    expect(fmtUsdt(12.345)).toBe('+12.35 USDT')
    expect(fmtUsdt(-3)).toBe('−3.00 USDT')
  })
  it('valorile de pornire: ±5 % in jurul pretului, 20 de trepte, neutral', () => {
    const d = defaultsFor(100)
    expect(d.lower).toBe(95); expect(d.upper).toBe(105); expect(d.grids).toBe(20); expect(d.direction).toBe('neutral')
  })
})
