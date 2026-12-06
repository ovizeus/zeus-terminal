import { describe, it, expect, beforeEach } from 'vitest'
import { syncGridBadge } from '../gridChartLines'

// [b522] Caseta „GRID BOT RUNNING" cu bec verde, sus in dreapta pe chart, cat ruleaza un grid pe moneda chartului.
describe('caseta grid de pe chart', () => {
  beforeEach(() => { document.body.innerHTML = '<div id="mc"></div>' })

  it('bot pornit → caseta cu bec si mediul; se pune o singura data', () => {
    syncGridBadge({ status: 'running', env: 'demo', holding: false } as any, 64)
    syncGridBadge({ status: 'running', env: 'demo', holding: false } as any, 64)
    const b = document.querySelectorAll('#zgChartBadge')
    expect(b).toHaveLength(1)
    expect(b[0].textContent).toMatch(/GRID BOT RUNNING/)
    expect(b[0].textContent).toMatch(/DEMO/)
    expect(b[0].querySelector('.zgcb-dot')).toBeTruthy()
    expect((b[0] as HTMLElement).style.right).toBe('72px') // langa axa preturilor, nu peste ea
    expect(b[0].getAttribute('role')).toBe('status')
  })
  it('pe bursa arata mediul; oprit dar tine pozitia → HOLDING, fara bec verde', () => {
    syncGridBadge({ status: 'running', env: 'testnet', holding: false } as any, 60)
    expect(document.getElementById('zgChartBadge')!.textContent).toMatch(/TESTNET/)
    syncGridBadge({ status: 'stopped', env: 'live', holding: true } as any, 60)
    const b = document.getElementById('zgChartBadge')!
    expect(b.textContent).toMatch(/GRID HOLDING/)
    expect(b.classList.contains('hold')).toBe(true)
  })
  it('fara bot → caseta dispare', () => {
    syncGridBadge({ status: 'running', env: 'demo' } as any, 60)
    syncGridBadge(null, 60)
    expect(document.getElementById('zgChartBadge')).toBeNull()
  })
  it('fara chart (#mc) nu face nimic', () => {
    document.body.innerHTML = ''
    expect(() => syncGridBadge({ status: 'running', env: 'demo' } as any, 60)).not.toThrow()
  })
})
