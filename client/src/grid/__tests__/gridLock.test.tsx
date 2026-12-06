import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render } from '@testing-library/react'
import { useGridLock, atLockFor, aresLock, gridStartLock, GridManualWarning } from '../gridLock'
import { useConfirmDialog } from '../../components/common/confirmDialog'
import { useAresSafetyActions } from '../../components/dock/ares/useAresActions'
import { useAresStore } from '../../stores/aresStore'

// [b511] Lacatele pe ecran (serverul le aplica oricum): mesajul spune DE CE si CE faci.
const demoGrid = [{ id: 7, env: 'demo', symbol: 'BTCUSDT' }]
beforeEach(() => {
  useGridLock.setState({ running: [], atDemo: false, atLive: false, aresActive: false, killActive: false })
  useConfirmDialog.setState({ req: null, _resolve: null } as any)
})

describe('regulile', () => {
  it('grid pe DEMO → AT pe DEMO are lacat, AT pe LIVE nu', () => {
    useGridLock.setState({ running: demoGrid })
    expect(atLockFor('demo')!.body).toMatch(/Zeus Grid is running on BTCUSDT \(DEMO\)/)
    expect(atLockFor('demo')!.body).toMatch(/stop the grid/i)
    expect(atLockFor('live')).toBeNull()
  })
  it('grid pe cont → ARES are lacat', () => {
    expect(aresLock()).toBeNull()
    useGridLock.setState({ running: demoGrid })
    expect(aresLock()!.title).toBe('ARES is locked')
  })
  it('AT armat pe DEMO / ARES pornit / kill → Start-ul grid-ului are lacat, cu ce ai de facut', () => {
    expect(gridStartLock('demo')).toBeNull()
    useGridLock.setState({ atDemo: true })
    expect(gridStartLock('demo')!.body).toMatch(/Disarm AutoTrade/)
    useGridLock.setState({ atDemo: false, aresActive: true })
    expect(gridStartLock('demo')!.body).toMatch(/Turn ARES OFF/)
    useGridLock.setState({ aresActive: false, killActive: true })
    expect(gridStartLock('demo')!.body).toMatch(/kill switch/i)
  })
})

describe('butonul ARES cu lacat', () => {
  it('apasat: arata mesajul si NU porneste ARES', async () => {
    useGridLock.setState({ running: demoGrid })
    const spy = vi.fn()
    useAresStore.setState({ aresActive: false, setAresActive: spy } as any)
    let act: any
    function Probe() { act = useAresSafetyActions(); return <span>{act.gridLocked ? 'LOCK' : 'free'}</span> }
    const { container } = render(<Probe />)
    expect(container.textContent).toBe('LOCK')
    const p = act.toggleActive()
    await Promise.resolve()
    expect(useConfirmDialog.getState().req!.title).toBe('ARES is locked')
    useConfirmDialog.getState().settle(true)
    await p
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('Manual Trade', () => {
  it('avertisment doar pe moneda si mediul grid-ului', () => {
    useGridLock.setState({ running: demoGrid })
    const a = render(<GridManualWarning symbol="BTCUSDT" mode="demo" />)
    expect(a.container.textContent).toMatch(/Zeus Grid is running on BTCUSDT/)
    const b = render(<GridManualWarning symbol="ETHUSDT" mode="demo" />)
    expect(b.container.textContent).toBe('')
    const c = render(<GridManualWarning symbol="BTCUSDT" mode="live" />)
    expect(c.container.textContent).toBe('')
    // [b514] pe bursa: moneda e blocata (serverul refuza ordinul)
    useGridLock.setState({ running: [{ id: 8, env: 'testnet', symbol: 'ETHUSDT' }] })
    const d = render(<GridManualWarning symbol="ETHUSDT" mode="live" />)
    expect(d.container.textContent).toMatch(/Manual orders on ETHUSDT are locked/)
  })
})
