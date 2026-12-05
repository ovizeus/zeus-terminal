import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { GridBotPanel } from '../GridBotPanel'
import { useConfirmDialog } from '../../common/confirmDialog'

// [b512] (i) langa „Simulator": spune userului ce face simulatorul si prin ce difera de bot.
beforeEach(() => {
  useConfirmDialog.setState({ req: null, _resolve: null } as any)
  ;(window as any).S = { price: 90000, symbol: 'BTCUSDT' }
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ ok: true, bots: [], fills: [] }), { status: 200 }))))
})

describe('(i) simulator', () => {
  it('apasat: explica testul pe trecut, ca nu pune ordine si ca botul e altceva', () => {
    const { getByRole } = render(<GridBotPanel />)
    fireEvent.click(getByRole('button', { name: /what the simulator does/i }))
    const req = useConfirmDialog.getState().req!
    expect(req.title).toMatch(/simulator/i)
    expect(req.body).toMatch(/past prices/i)
    expect(req.body).toMatch(/no orders/i)
    expect(req.body).toMatch(/Start on DEMO/)
  })
})

describe('dock: pictograme verzi + lumina pe dedesubt', () => {
  const css = readFileSync(join(__dirname, '../../../styles/dockGlow.css'), 'utf8')
  it('toate pictogramele verzi (si cea deschisa, si OMEGA)', () => {
    expect(css).toMatch(/#zeus-dock \.zd-item \.zd-icon svg[^{]*\{[^}]*color:\s*var\(--zd-green\)\s*!important/)
    expect(css).toMatch(/\[data-dock="omega"\]/)
  })
  it('lumina: doar transform (placa grafica), reaprinsa pe telefon cu !important, PORNITA si la reduce-motion (telefonul lui il are, b513)', () => {
    expect(css).toMatch(/@keyframes zd-sweep[^}]*translate3d/)
    expect(css).toMatch(/animation-name:\s*zd-sweep\s*!important/)
    expect(css).not.toMatch(/prefers-reduced-motion[\s\S]*display:\s*none/)
    expect(css).not.toMatch(/filter:\s*blur/)
  })
})

describe('[b513] BYOI curcubeu: se misca si cu „reduce motion" (telefonul lui il are)', () => {
  const tb = readFileSync(join(__dirname, '../../../styles/chartToolbar.css'), 'utf8')
  it('animatia zt-rainbow nu mai e ascunsa sub prefers-reduced-motion: no-preference', () => {
    expect(tb).toMatch(/animation-name:\s*zt-rainbow\s*!important/)
    expect(tb).not.toMatch(/prefers-reduced-motion:\s*no-preference[^{]*\{[^@]*zt-rainbow/)
  })
})
