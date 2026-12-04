// [b482 2026-12-04] Operatorul: „toate cardurile de la burse 3D, lasa alea coming soon si pune Gate sub Bybit".
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { MultiExchangePage } from '../MultiExchangePage'
import { ExchangeCard } from '../ExchangeCard'
import { ComingSoonCard } from '../ComingSoonCard'

describe('[b482] exchange cards', () => {
  it('Gate sits right after Bybit, and every coming-soon card is kept', () => {
    const { container } = render(<MultiExchangePage />)
    const ids = Array.from(container.querySelectorAll('[data-testid^="exchange-card-"],[data-testid^="coming-soon-card-"]'))
      .map((e) => e.getAttribute('data-testid'))
      .filter((t) => t && !t.endsWith('-stale'))
    const by = ids.indexOf('exchange-card-bybit')
    expect(by).toBeGreaterThanOrEqual(0)
    expect(ids[by + 1]).toMatch(/gate/)
    for (const n of ['okx', 'hyperliquid', 'bitget', 'mexc', 'htx']) expect(ids.join(' ')).toContain(n)
  })

  it('real and coming-soon cards carry the 3D plate class', () => {
    const a = render(<ExchangeCard id="bybit" label="BYBIT" status="inactive" onClick={() => {}} />)
    expect((a.container.firstChild as HTMLElement).className).toContain('zx-card3d')
    const b = render(<ComingSoonCard label="OKX" />)
    expect((b.container.firstChild as HTMLElement).className).toContain('zx-card3d')
  })
})

describe('[b483] Gate is a real exchange now', () => {
  it('Gate card is a connectable exchange card (not coming soon), right after Bybit', () => {
    const { container } = render(<MultiExchangePage />)
    expect(container.querySelector('[data-testid="exchange-card-gate"]')).toBeTruthy()
    expect(container.querySelector('[data-testid="coming-soon-card-gate"]')).toBeNull()
  })
})

describe('[b484] every exchange card has the same size', () => {
  it('grid rows are equal and every card fills its cell', () => {
    const { container } = render(<MultiExchangePage />)
    const grid = container.querySelector('[data-testid="exchange-grid"]') as HTMLElement
    expect(grid.style.gridAutoRows).toBe('1fr')
    const cards = Array.from(grid.children) as HTMLElement[]
    expect(cards.length).toBeGreaterThanOrEqual(8)
    for (const c of cards) {
      expect(c.style.height).toBe('100%')
      expect(c.style.boxSizing).toBe('border-box')
    }
  })
})

import { ExchangeDetail } from '../ExchangeDetail'
describe('[b485] 3D buttons and boxes inside the exchange screens', () => {
  it('detail view: panel, inputs and buttons carry the 3D classes', () => {
    const { container } = render(<ExchangeDetail exchangeId="gate" onBack={() => {}} />)
    expect(container.querySelector('.zx-detail3d')).toBeTruthy()
    expect(container.querySelector('.zx-panel3d')).toBeTruthy()
    expect(container.querySelectorAll('input.zx-input3d').length).toBe(2)
    expect(container.querySelectorAll('button.zx-btn3d').length).toBeGreaterThanOrEqual(3)
  })
  it('the card SWITCH button is 3D', () => {
    const { container } = render(<ExchangeCard id="gate" label="GATE" status="switchable" account={{ mode: 'live', maskedKey: 'ab***', balance: 1 } as any} onClick={() => {}} onSwitch={() => {}} />)
    expect(container.querySelector('[data-testid="exchange-switch-gate"]')!.className).toContain('zx-btn3d')
  })
})
