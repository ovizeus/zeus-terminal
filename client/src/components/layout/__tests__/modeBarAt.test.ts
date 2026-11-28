import { describe, it, expect } from 'vitest'

// [2026-11-28] Cerut de operator: punctul din bara EXECUTION MODE (era mov fix) devine VERDE cand
// AutoTrade are pozitii deschise (cu „AUTOTRADE ON" mic langa) si ROSU cand nu are, cu starea AT
// scrisa langa. La fel pe DEMO, TESTNET si REAL — conteaza doar pozitiile modului curent.

import { atBarState } from '../modeBarAt'

const at = (o: any = {}) => ({ autoTrade: true, ...o })
const man = (o: any = {}) => ({ autoTrade: false, ...o })

describe('starea AT din bara de mod', () => {
  it('pozitii AT deschise → verde, AUTOTRADE ON cu numarul lor', () => {
    expect(atBarState({ enabled: true, killed: false, positions: [at(), at(), man()] }))
      .toEqual({ tone: 'on', text: 'AUTOTRADE ON · 2 OPEN' })
  })
  it('AT pornit dar fara pozitii → rosu, scrie ca asteapta', () => {
    expect(atBarState({ enabled: true, killed: false, positions: [man()] }))
      .toEqual({ tone: 'off', text: 'AUTOTRADE ON · NO POSITIONS' })
  })
  it('AT oprit → rosu, AUTOTRADE OFF', () => {
    expect(atBarState({ enabled: false, killed: false, positions: [] }))
      .toEqual({ tone: 'off', text: 'AUTOTRADE OFF' })
  })
  it('kill switch → rosu, KILL SWITCH chiar daca mai sunt pozitii', () => {
    expect(atBarState({ enabled: true, killed: true, positions: [] }).text).toBe('AUTOTRADE KILL SWITCH')
  })
  it('pozitiile AT inca deschise dupa ce AT a fost oprit tot se vad (verde)', () => {
    expect(atBarState({ enabled: false, killed: false, positions: [at()] }))
      .toEqual({ tone: 'on', text: 'AUTOTRADE ON · 1 OPEN' })
  })
  it('pozitiile inchise si intrarile stricate nu se numara', () => {
    expect(atBarState({ enabled: true, killed: false, positions: [at({ closed: true }), null, undefined] as any }).tone).toBe('off')
    expect(atBarState({ enabled: true, killed: false, positions: undefined as any }).tone).toBe('off')
  })
})
