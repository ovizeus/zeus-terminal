import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { AutoTradePanel } from '../AutoTradePanel'
import { useATStore } from '../../../stores'
import { useGridLock } from '../../../grid/gridLock'
import { useConfirmDialog } from '../../common/confirmDialog'

vi.mock('../../../trading/autotrade', async (importOriginal) => {
  const actual: any = await importOriginal()
  return { ...actual, resetKillSwitch: vi.fn() }
})

// [b511] AT cu lacat cand Zeus Grid ruleaza pe acelasi mediu.
beforeEach(() => {
  useATStore.getState().reset()
  useGridLock.setState({ running: [], atDemo: false, atLive: false, aresActive: false, killActive: false })
  useConfirmDialog.setState({ req: null, _resolve: null } as any)
  ;(window as any).toggleAutoTrade = vi.fn()
})

describe('Arm cu lacat', () => {
  it('grid pe DEMO, AT pe DEMO: butonul are lacat; apasat arata mesajul si NU armeaza', () => {
    useGridLock.setState({ running: [{ id: 7, env: 'demo', symbol: 'BTCUSDT' }] })
    const { container, getByRole } = render(<AutoTradePanel />)
    const btn = getByRole('button', { name: /arm/i })
    expect(container.querySelector('[data-testid="at-arm-lock"]')).toBeTruthy()
    fireEvent.click(btn)
    expect((window as any).toggleAutoTrade).not.toHaveBeenCalled()
    expect(useConfirmDialog.getState().req!.title).toBe('AutoTrade is locked')
    expect(useConfirmDialog.getState().req!.body).toMatch(/Zeus Grid is running on BTCUSDT \(DEMO\)/)
  })
  it('fara grid: Arm merge ca inainte', () => {
    const { container, getByRole } = render(<AutoTradePanel />)
    expect(container.querySelector('[data-testid="at-arm-lock"]')).toBeNull()
    fireEvent.click(getByRole('button', { name: /arm/i }))
    expect((window as any).toggleAutoTrade).toHaveBeenCalled()
  })
})
