import { describe, it, expect } from 'vitest'
import { gridLinesFor, syncGridLines } from '../gridChartLines'

// [b515] Treptele botului pe chart: cumparari verde, vanzari rosu, marginile intervalului, SL/TP.
const bot: any = {
  id: 7, env: 'demo', symbol: 'BTCUSDT', status: 'running', holding: false,
  params: { lower: 90, upper: 110, stopLoss: 85, takeProfit: 120 },
  buyOrders: [95, 90], sellOrders: [105, 110],
}

describe('liniile', () => {
  it('cumparari verzi, vanzari rosii, interval, SL/TP; eticheta pe axa doar la cele importante', () => {
    const L = gridLinesFor(bot)
    const by = (k: string) => L.filter((l) => l.kind === k)
    expect(by('buy').map((l) => l.price)).toEqual([95, 90])
    expect(by('sell').map((l) => l.price)).toEqual([105, 110])
    expect(by('range').map((l) => l.price).sort((a, b) => a - b)).toEqual([90, 110])
    expect(by('sl')[0].price).toBe(85)
    expect(by('tp')[0].price).toBe(120)
    expect(by('buy')[0].color).toMatch(/^#(00d97a|19e08a|0ecb81)/i)
    // pe axa: interval, SL, TP si cel mai apropiat ordin de fiecare parte
    const axis = L.filter((l) => l.axis).map((l) => l.key).sort()
    expect(axis).toEqual(['buy:95', 'range:110', 'range:90', 'sell:105', 'sl', 'tp'].sort())
  })
  it('bot oprit fara pozitie → nimic; oprit cu pozitia pastrata → doar SL/TP', () => {
    expect(gridLinesFor({ ...bot, status: 'stopped' })).toEqual([])
    const held = gridLinesFor({ ...bot, status: 'stopped', holding: true })
    expect(held.map((l) => l.kind).sort()).toEqual(['sl', 'tp'])
  })
})

describe('pe serie', () => {
  function fakeSeries() {
    const lines = new Set<any>()
    return {
      lines,
      createPriceLine: (o: any) => { const l = { o }; lines.add(l); return l },
      removePriceLine: (l: any) => { lines.delete(l) },
    }
  }
  it('adauga ce lipseste, scoate ce nu mai e; aceeasi linie nu se redeseneaza', () => {
    const s = fakeSeries()
    const st = { series: null as any, map: new Map() }
    syncGridLines(st, s, gridLinesFor(bot))
    expect(s.lines.size).toBe(8)
    const first = [...s.lines][0]
    syncGridLines(st, s, gridLinesFor({ ...bot, buyOrders: [95], sellOrders: [105, 110] }))
    expect(s.lines.size).toBe(7)
    expect(s.lines.has(first)).toBe(true)
    syncGridLines(st, s, [])
    expect(s.lines.size).toBe(0)
  })
  it('seria noua (alt tip de lumanari) → liniile se pun din nou pe ea', () => {
    const a = fakeSeries(), b = fakeSeries()
    const st = { series: null as any, map: new Map() }
    syncGridLines(st, a, gridLinesFor(bot))
    syncGridLines(st, b, gridLinesFor(bot))
    expect(b.lines.size).toBe(8)
  })
})
