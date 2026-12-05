/** [b489] Pagina ARES pe imaginea operatorului: valorile din imagine sunt sterse, aici vin cele reale. */
import { describe, it, expect, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import { AresPrimeHero, pnl24h } from '../AresPrimeHero'
import { useAresStore } from '../../../../stores/aresStore'

const NOW = 1_800_000_000_000
describe('[b489] pnl24h', () => {
  it('sums only trades closed in the last 24h (ms or seconds)', () => {
    const j = [
      { pnl: 10, closed_at: NOW - 3_600_000 },
      { pnl: -4, closed_at: Math.floor((NOW - 7_200_000) / 1000) },
      { pnl: 100, closed_at: NOW - 30 * 3_600_000 },
      { pnl: null, closed_at: NOW },
    ]
    expect(pnl24h(j, NOW)).toBe(6)
    expect(pnl24h([], NOW)).toBe(0)
  })
})

describe('[b489] AresPrimeHero', () => {
  beforeEach(() => { useAresStore.setState(useAresStore.getInitialState()) })
  it('shows the live wallet, confidence, 24h PnL, core state and switches', () => {
    const s = useAresStore.getState()
    useAresStore.setState({
      aresActive: true, realOptIn: false, srv: {} as any,
      journal: [{ pnl: 12.5, closed_at: Date.now() - 1000 }],
      ui: { ...s.ui, confidence: 64, wallet: { ...s.ui.wallet, balance: 1234.5 }, core: { ...s.ui.core, label: 'FOCUSED', color: '#f0c040' } },
    })
    const { getByTestId } = render(<AresPrimeHero />)
    expect(getByTestId('ap-wallet').textContent).toBe('$1,234.50')
    expect(getByTestId('ap-conf').textContent).toBe('64%')
    expect(getByTestId('ap-pnl').textContent).toBe('+$12.50')
    expect(getByTestId('ap-core').textContent).toBe('FOCUSED')
    expect(getByTestId('ap-st-ares').textContent).toBe('ON')
    expect(getByTestId('ap-st-real').textContent).toBe('OFF')
    expect(getByTestId('ap-st-kill').textContent).toBe('OFF')
  })
  it('the painted buttons are our real controls, with the ids the app already uses', () => {
    const { container } = render(<AresPrimeHero />)
    for (const id of ['ares-active-btn', 'ares-real-optin-btn', 'ares-kill-btn', 'ares-wallet-add-btn', 'ares-wallet-withdraw-btn', 'ares-wallet-balance'])
      expect(container.querySelector('#' + id)).toBeTruthy()
    expect((container.querySelector('#ares-active-btn') as HTMLElement).tagName).toBe('BUTTON')
  })
  it('never shows the numbers painted in the artwork', () => {
    const { container } = render(<AresPrimeHero />)
    expect(container.textContent).not.toMatch(/5,340\.27|97%|112\.45|TRANSCENDENT/)
  })
  it('[b500] OBSERVE → TRANSCEND sunt randuri vii din serverul ARES', () => {
    useAresStore.setState({
      aresActive: false, killSwitch: false,
      srv: { lastDecision: { ts: Date.now() - 5000, confidence: 58, stateId: 'DETERMINED', watchOnly: true }, engine: { totalTrades: 3, winRate10: 33 }, trajectory: { delta: -1.2 } } as any,
    })
    const { getByTestId } = render(<AresPrimeHero />)
    const txt = getByTestId('ap-stages').textContent || ''
    for (const w of ['OBSERVE', 'ANALYZE', 'EXECUTE', 'ADAPT', 'EVOLVE', 'TRANSCEND']) expect(txt).toContain(w)
    expect(txt).toContain('58%')
    expect(txt).toContain('OFF')
    expect(txt).toContain('DETERMINED')
    expect(txt).toContain('3 T')
    expect(txt).toContain('−1.2%')
  })
})
