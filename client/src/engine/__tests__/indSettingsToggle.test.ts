import { describe, it, expect, beforeEach } from 'vitest'
import { IND_SETTINGS } from '../../core/state'
import { openIndSettings, applyIndSettings } from '../indicators'

// [b471] TERMINATOR WIN RATE: caseta se porneste/opreste din setarile indicatorului.
describe('boolean indicator settings', () => {
  const w = window as any
  beforeEach(() => {
    w.IND_SETTINGS = IND_SETTINGS
    w.INDICATORS = w.INDICATORS || [{ id: 'terminator', ico: '', name: 'TERMINATOR' }]
    w.S = w.S || {}; w.S.activeInds = {}
    IND_SETTINGS.terminator.statsBox = true
  })
  it('TERMINATOR ships with the win-rate box on', () => {
    expect(IND_SETTINGS.terminator.statsBox).toBe(true)
  })
  it('renders a checkbox for a boolean setting and saves it unchecked', () => {
    openIndSettings('terminator')
    const cb = document.getElementById('indset-terminator-statsBox') as HTMLInputElement
    expect(cb).toBeTruthy()
    expect(cb.type).toBe('checkbox')
    expect(cb.checked).toBe(true)
    cb.checked = false
    applyIndSettings('terminator')
    expect(IND_SETTINGS.terminator.statsBox).toBe(false)
    expect(IND_SETTINGS.terminator.period).toBe(10)
  })
})
