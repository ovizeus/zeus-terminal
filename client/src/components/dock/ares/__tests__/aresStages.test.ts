import { describe, it, expect } from 'vitest'
import { aresStages } from '../aresStages'

// [b500] Lista OBSERVE → TRANSCEND din imaginea ARES era doar pictata. Acum fiecare rand
// arata o valoare reala din serverul ARES (vederea de piata din b499 + motorul + misiunea).
const NOW = 1_800_000_000_000
const srv = (over: any = {}) => ({
  lastDecision: { ts: NOW - 20_000, confidence: 64, stateId: 'FOCUSED', watchOnly: true, shouldTrade: false, reasons: ['ARES is OFF — watching only'] },
  engine: { totalTrades: 12, totalWins: 7, winRate10: 60, consecutiveLoss: 0 },
  trajectory: { delta: 3.4 },
  ...over,
})
const get = (rows: any[], k: string) => rows.find((r) => r.key === k)

describe('aresStages', () => {
  it('are cele 6 randuri, in ordinea din imagine', () => {
    const rows = aresStages(srv(), { aresActive: false, killSwitch: false, openCount: 0 }, NOW)
    expect(rows.map((r) => r.key)).toEqual(['OBSERVE', 'ANALYZE', 'EXECUTE', 'ADAPT', 'EVOLVE', 'TRANSCEND'])
  })

  it('OBSERVE/ANALYZE: piata proaspata → aprinse, cu varsta si confidence', () => {
    const rows = aresStages(srv(), { aresActive: false, killSwitch: false, openCount: 0 }, NOW)
    expect(get(rows, 'OBSERVE')).toMatchObject({ tone: 'on', value: 'LIVE 20s' })
    expect(get(rows, 'ANALYZE')).toMatchObject({ tone: 'on', value: '64%' })
  })

  it('OBSERVE/ANALYZE: date vechi (>3 min) sau lipsa → stinse, fara cifre inventate', () => {
    const old = aresStages(srv({ lastDecision: { ts: NOW - 10 * 60_000, confidence: 70, stateId: 'FOCUSED' } }), { aresActive: false, killSwitch: false, openCount: 0 }, NOW)
    expect(get(old, 'OBSERVE')).toMatchObject({ tone: 'off', value: 'STALE 10m' })
    expect(get(old, 'ANALYZE')).toMatchObject({ tone: 'off', value: '—' })
    const none = aresStages(null, { aresActive: false, killSwitch: false, openCount: 0 }, NOW)
    expect(get(none, 'OBSERVE')).toMatchObject({ tone: 'off', value: 'NO DATA' })
  })

  it('EXECUTE: OFF / KILL / ON cu pozitii deschise', () => {
    const s = srv()
    expect(get(aresStages(s, { aresActive: false, killSwitch: false, openCount: 0 }, NOW), 'EXECUTE')).toMatchObject({ tone: 'off', value: 'OFF' })
    expect(get(aresStages(s, { aresActive: true, killSwitch: true, openCount: 0 }, NOW), 'EXECUTE')).toMatchObject({ tone: 'bad', value: 'KILL' })
    expect(get(aresStages(s, { aresActive: true, killSwitch: false, openCount: 2 }, NOW), 'EXECUTE')).toMatchObject({ tone: 'on', value: '2 OPEN' })
    expect(get(aresStages(s, { aresActive: true, killSwitch: false, openCount: 0 }, NOW), 'EXECUTE')).toMatchObject({ tone: 'on', value: 'READY' })
  })

  it('ADAPT: starea motorului; starile de aparare sunt avertisment', () => {
    expect(get(aresStages(srv(), { aresActive: false, killSwitch: false, openCount: 0 }, NOW), 'ADAPT')).toMatchObject({ tone: 'on', value: 'FOCUSED' })
    const def = srv({ lastDecision: { ts: NOW - 5000, confidence: 40, stateId: 'REVENGE_GUARD' } })
    expect(get(aresStages(def, { aresActive: true, killSwitch: false, openCount: 0 }, NOW), 'ADAPT')).toMatchObject({ tone: 'warn', value: 'REVENGE GUARD' })
  })

  it('EVOLVE: tranzactii invatate + win rate; zero tranzactii → stins', () => {
    expect(get(aresStages(srv(), { aresActive: false, killSwitch: false, openCount: 0 }, NOW), 'EVOLVE')).toMatchObject({ tone: 'on', value: '12 T · 60%' })
    expect(get(aresStages(srv({ engine: { totalTrades: 0 } }), { aresActive: false, killSwitch: false, openCount: 0 }, NOW), 'EVOLVE')).toMatchObject({ tone: 'off', value: '0 T' })
  })

  it('TRANSCEND: fata de planul misiunii (traiectoria)', () => {
    expect(get(aresStages(srv(), { aresActive: false, killSwitch: false, openCount: 0 }, NOW), 'TRANSCEND')).toMatchObject({ tone: 'on', value: '+3.4%' })
    expect(get(aresStages(srv({ trajectory: { delta: -6.25 } }), { aresActive: false, killSwitch: false, openCount: 0 }, NOW), 'TRANSCEND')).toMatchObject({ tone: 'bad', value: '−6.3%' })
    expect(get(aresStages(srv({ trajectory: {} }), { aresActive: false, killSwitch: false, openCount: 0 }, NOW), 'TRANSCEND')).toMatchObject({ tone: 'off', value: '—' })
  })
})
