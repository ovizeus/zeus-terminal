import { describe, it, expect } from 'vitest'
import { BrainRenderer } from '../brainRender'
import { Derived, type Raw } from '../brainDerived'
import { C } from '../brainStrings'

// [2026-11-29] b456, cerut de operator: in replay, un „REPLAY" mare, rosu, pulsand, in mijlocul radarului,
// ca nimeni sa nu creada ca vede piata live.
function recordingCtx() {
    const texts: Array<{ s: string; x: number; y: number; alpha: number; fill: string; font: string }> = []
    const state: any = { globalAlpha: 1 }
    const ctx: any = new Proxy(state, {
        get(t: any, k: string) {
            if (k in t) return t[k]
            if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} })
            if (k === 'fillText') return (s: string, x: number, y: number) => texts.push({ s, x, y, alpha: t.globalAlpha, fill: String(t.fillStyle), font: String(t.font) })
            return () => {}
        },
        set(t: any, k, v) { t[k] = v; return true },
    })
    return { ctx, texts }
}
const raw: Raw = { rt: new Array(12).fill(0.5), tf: new Array(12).fill(0.5), sl: new Array(12).fill(0.5), att: null, ml: null, gatesFailing: [], gatesUnknown: [],
    conf: 50, thr: 65, mode: 'LONG', modeLabel: 'LONG MODE', signalActive: false, dead: false, position: null, closeMsg: '', main: 'BTC', sats: [] }

function badge(t: number, rp: any, focus = false, reduced = false) {
    const { ctx, texts } = recordingCtx()
    new BrainRenderer(ctx).render(new Derived().build(raw), t, 0.016, rp, { focus, reduced, best: null, sound: () => {}, info: () => {} })
    return texts.find((x) => x.s === 'REPLAY')
}

describe('eticheta REPLAY din mijlocul radarului', () => {
    it('apare in mijloc, mare si rosie, doar in replay', () => {
        const b = badge(1, { id: '17917', x: 4 })
        expect(b).toBeTruthy()
        expect(Math.abs(b!.x - C)).toBeLessThan(2)
        expect(Math.abs(b!.y - C)).toBeLessThan(6)
        expect(b!.font).toMatch(/\b(2[4-9]|3\d)px/)
        expect(b!.fill.toLowerCase()).toMatch(/ff3b4e|255,\s*59,\s*78/)
        expect(badge(1, null)).toBeUndefined()
    })
    it('pulseaza (luminozitatea se schimba in timp)', () => {
        const a = [0, 0.35, 0.7, 1.05].map((t) => badge(t, { id: '1' })!.alpha)
        expect(Math.max(...a) - Math.min(...a)).toBeGreaterThan(0.25)
        expect(Math.min(...a)).toBeGreaterThan(0.4)        // nu dispare niciodata
    })
    it('cu animatii reduse si Focus ON sta aprinsa, fara pulsare', () => {
        const a = [0, 0.35, 0.7].map((t) => badge(t, { id: '1' }, true, true)!.alpha)
        expect(new Set(a).size).toBe(1)
        expect(a[0]).toBe(1)
    })
})
