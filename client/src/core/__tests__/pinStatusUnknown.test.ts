import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// [2026-11-28] Gasit in jurnalul nginx: /auth/pin/status refuzat de limita de cereri (503).
// _pinIsSet() raspundea „false" la orice refuz → lacatul se RIDICA si semnul de pe dispozitiv se stergea.
// Un raspuns lipsa nu inseamna „nu exista PIN": nu se schimba nimic si se intreaba din nou.

const w = window as any
async function load() {
  vi.resetModules()
  const misc = await import('../bootstrapMisc')
  const hint = await import('../pinHint')
  const { usePinLockStore } = await import('../../stores/pinLockStore')
  usePinLockStore.getState().setVisible(false)
  w._zeusUserId = 7
  return { misc, hint, lock: usePinLockStore }
}
const refused = () => ({ ok: false, status: 503, json: async () => { throw new Error('html') } })
const answer = (pinSet: boolean) => ({ ok: true, status: 200, json: async () => ({ pinSet }) })

beforeEach(() => { localStorage.clear(); sessionStorage.clear() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('starea PIN necunoscuta nu deschide aplicatia', () => {
  it('refuz 503 cu lacatul pus → lacatul ramane si semnul ramane', async () => {
    const { misc, hint, lock } = await load()
    vi.useFakeTimers()
    hint.pinHintSet('7', true); lock.getState().setVisible(true)
    vi.stubGlobal('fetch', vi.fn(async () => refused()))
    await misc._pinCheckLock()
    expect(lock.getState().visible).toBe(true)
    expect(hint.pinHintGet('7')).toBe(true)
  })
  it('fara retea, semn de PIN, sesiune nedeblocata → lacatul se pune', async () => {
    const { misc, hint, lock } = await load()
    vi.useFakeTimers()
    hint.pinHintSet('7', true)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    await misc._pinCheckLock()
    expect(lock.getState().visible).toBe(true)
  })
  it('sesiune deja deblocata + refuz → nu se blocheaza din nou', async () => {
    const { misc, hint, lock } = await load()
    vi.useFakeTimers()
    hint.pinHintSet('7', true); sessionStorage.setItem('zeus_pin_unlocked', '1')
    vi.stubGlobal('fetch', vi.fn(async () => refused()))
    await misc._pinCheckLock()
    expect(lock.getState().visible).toBe(false)
  })
  it('dispozitiv fara semn: intreaba din nou si pune lacatul cand serverul raspunde', async () => {
    const { misc, lock } = await load()
    vi.useFakeTimers()
    const f = vi.fn().mockResolvedValueOnce(refused()).mockResolvedValue(answer(true))
    vi.stubGlobal('fetch', f)
    await misc._pinCheckLock()
    expect(lock.getState().visible).toBe(false)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(lock.getState().visible).toBe(true)
  })
  it('reincercarile se opresc (nu bate serverul la nesfarsit)', async () => {
    const { misc } = await load()
    vi.useFakeTimers()
    const f = vi.fn(async () => refused())
    vi.stubGlobal('fetch', f)
    await misc._pinCheckLock()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(f.mock.calls.length).toBeLessThanOrEqual(6)
    expect(f.mock.calls.length).toBeGreaterThan(1)
  })
  it('serverul raspunde clar „nu exista PIN" → lacatul se ridica si semnul se sterge (ca inainte)', async () => {
    const { misc, hint, lock } = await load()
    hint.pinHintSet('7', true); lock.getState().setVisible(true)
    vi.stubGlobal('fetch', vi.fn(async () => answer(false)))
    await misc._pinCheckLock()
    expect(lock.getState().visible).toBe(false)
    expect(hint.pinHintGet('7')).toBe(false)
  })
  it('_pinIsSet spune null cand nu stie si nu tine minte necunoscutul', async () => {
    const { misc } = await load()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(refused()).mockResolvedValue(answer(true)))
    expect(await misc._pinIsSet()).toBeNull()
    expect(await misc._pinIsSet()).toBe(true)
  })
})
