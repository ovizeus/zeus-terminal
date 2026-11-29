import { describe, it, expect, beforeEach, vi } from 'vitest'

// [2026-11-29] b457: inainte de chei REALE, serverul cere acceptarea riscului (LIVE_RISK_REQUIRED).
// Aplicatia arata riscul in cuvinte clare; numai un „I accept the risk" apasat retrimite cheile.
const confirms: any[] = []
let answer = { confirmed: true }
vi.mock('../../components/common/confirmDialog', () => ({
  appConfirm: vi.fn(async (req: any) => { confirms.push(req); return answer }),
}))
import { useMultiExchangeStore } from '../multiExchangeStore'

const bodies: any[] = []
function serverSays(...replies: any[]) {
  vi.spyOn(global, 'fetch').mockImplementation(async (_u: any, init: any) => {
    bodies.push(JSON.parse(init.body))
    return { ok: true, status: 200, json: async () => replies.shift() } as any
  })
}

beforeEach(() => { confirms.length = 0; bodies.length = 0; answer = { confirmed: true }; vi.restoreAllMocks() })

describe('chei reale: acceptarea riscului', () => {
  it('arata riscul si retrimite cu versiunea acceptata', async () => {
    serverSays({ ok: false, code: 'LIVE_RISK_REQUIRED', version: 'V2' }, { ok: true, mode: 'live', maskedKey: '****' })
    const r = await useMultiExchangeStore.getState().saveAccount('binance', 'k'.repeat(12), 's'.repeat(12), 'live')
    expect(r.ok).toBe(true)
    expect(confirms).toHaveLength(1)
    expect(confirms[0].tone).toBe('danger')
    expect(confirms[0].confirmLabel).toBe('I accept the risk')
    expect(confirms[0].body).toMatch(/REAL money/)
    expect(confirms[0].body).toMatch(/withdraw/i)
    expect(confirms[0].body).toMatch(/Terms of Service/)
    expect(bodies[1]).toMatchObject({ mode: 'live', liveRiskAccepted: 'V2' })
  })
  it('Cancel: nu se retrimite nimic', async () => {
    answer = { confirmed: false }
    serverSays({ ok: false, code: 'LIVE_RISK_REQUIRED', version: 'V2' })
    const r = await useMultiExchangeStore.getState().saveAccount('binance', 'k'.repeat(12), 's'.repeat(12), 'live')
    expect(r.ok).toBe(false)
    expect(bodies).toHaveLength(1)
  })
  it('cu 2FA pornit: codul si acceptarea ajung amandoua', async () => {
    let n = 0
    vi.mocked((await import('../../components/common/confirmDialog')).appConfirm).mockImplementation(async (req: any) => {
      confirms.push(req); n++
      return n === 1 ? { confirmed: true, text: '123 456' } : { confirmed: true }
    })
    serverSays({ ok: false, code: 'TOTP_REQUIRED' }, { ok: false, code: 'LIVE_RISK_REQUIRED', version: 'V2' }, { ok: true, mode: 'live' })
    const r = await useMultiExchangeStore.getState().saveAccount('bybit', 'k'.repeat(12), 's'.repeat(12), 'live')
    expect(r.ok).toBe(true)
    expect(bodies[2]).toMatchObject({ totpCode: '123456', liveRiskAccepted: 'V2' })
  })
})
