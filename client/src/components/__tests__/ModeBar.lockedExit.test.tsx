/** [b487] LIVE fara cheie („LIVE — LOCKED") nu avea iesire: butonul refuza si trecerea pe DEMO. */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'

const switchSpy = vi.fn()
vi.mock('../../data/marketDataTrading', () => ({ switchGlobalMode: (m: string) => switchSpy(m) }))
vi.mock('../../core/betaGate', () => ({ getAccessLevel: () => 'full', isAccessLevelKnown: () => true, showBetaNotice: vi.fn() }))

import { ModeBar } from '../layout/ModeBar'
import { useATStore, useUiStore } from '../../stores'

describe('[b487] LIVE LOCKED → back to DEMO', () => {
  beforeEach(() => {
    switchSpy.mockReset()
    useATStore.setState(useATStore.getInitialState())
    useUiStore.setState(useUiStore.getInitialState())
  })
  it('engine on live with no valid key: the button offers DEMO and switches to demo', () => {
    useATStore.setState({ mode: 'live' })
    useUiStore.setState({ executionEnv: null })
    const { container } = render(<ModeBar />)
    const btn = container.querySelector('#zmbBtn') as HTMLButtonElement
    expect(btn.textContent).toMatch(/ACTIVATE DEMO/)
    fireEvent.click(btn)
    expect(switchSpy).toHaveBeenCalledWith('demo')
  })
  it('the bar still says LIVE — LOCKED, so the user sees why live is not trading', () => {
    useATStore.setState({ mode: 'live' })
    useUiStore.setState({ executionEnv: null })
    const { container } = render(<ModeBar />)
    expect(container.querySelector('#zmbMode')!.textContent).toBe('LIVE — LOCKED')
  })
})

describe('[b487] legacy mode bar: same exit', () => {
  it('_modeBarSwitch on LIVE LOCKED switches to demo', async () => {
    const w = window as any
    w.AT = { _serverMode: 'live' }
    w._executionEnv = null
    const { _modeBarSwitch } = await import('../../ui/modebar')
    switchSpy.mockReset()
    _modeBarSwitch()
    expect(switchSpy).toHaveBeenCalledWith('demo')
  })
})
