import { useEffect, useRef, useState } from 'react'
import type { Mood } from './omegaApi'
import { MOOD_COLOR } from './omegaApi'
import { TheOrbFluid } from './TheOrbFluid'
import { loadThree, startReactor, type ReactorHandle } from './omegaReactor'
import { useMarketStore } from '../../stores'

/**
 * [b525] The Orb = Reactorul Ω (omegaReactor.ts): Ω auriu 3D, 5 inele in culoarea starii,
 * BTC/ETH pe orbita (verde/rosu dupa 24h), val de lumina la fiecare gand nou.
 * Daca three.js sau WebGL nu merg → orbul vechi (TheOrbFluid). Revenire completa: tag pre-b525.
 * Se opreste cand nu e pe ecran sau aplicatia e in fundal. Merge si cu „reduce motion"
 * pornit — operatorul il are pornit (b513).
 */
interface Props {
    mood: Mood
    intensity: number
    /** se schimba la fiecare gand nou (id-ul ultimului) → val de lumina */
    pulseKey?: number | string | null
}

export function TheOrb({ mood, intensity, pulseKey }: Props) {
    const [mode, setMode] = useState<'loading' | 'reactor' | 'fluid'>('loading')
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const rootRef = useRef<HTMLDivElement | null>(null)
    const hRef = useRef<ReactorHandle | null>(null)
    const moodColor = MOOD_COLOR[mood] || '#00d4ff'
    const btcChg = useMarketStore((s) => (s.wlPrices && s.wlPrices.BTCUSDT ? s.wlPrices.BTCUSDT.chg : null))
    const ethChg = useMarketStore((s) => (s.wlPrices && s.wlPrices.ETHUSDT ? s.wlPrices.ETHUSDT.chg : null))

    // incarcare three.js → reactor; altfel orbul vechi
    useEffect(() => {
        let alive = true
        loadThree().then(
            () => { if (alive) setMode('reactor') },
            () => { if (alive) setMode('fluid') },
        )
        return () => { alive = false }
    }, [])

    useEffect(() => {
        if (mode !== 'reactor') return
        const canvas = canvasRef.current, root = rootRef.current
        if (!canvas || !root) return
        const h = startReactor(canvas, (window as any).THREE)
        if (!h) { setMode('fluid'); return }
        hRef.current = h
        let onScreen = true
        const apply = () => h.setActive(onScreen && !document.hidden)
        const io = typeof IntersectionObserver !== 'undefined'
            ? new IntersectionObserver((es) => { onScreen = es.some((e) => e.isIntersecting); apply() })
            : null
        if (io) io.observe(root)
        const onVis = () => apply()
        document.addEventListener('visibilitychange', onVis)
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => h.resize()) : null
        if (ro) ro.observe(root)
        return () => {
            if (io) io.disconnect()
            if (ro) ro.disconnect()
            document.removeEventListener('visibilitychange', onVis)
            h.stop(); hRef.current = null
        }
    }, [mode])

    useEffect(() => { hRef.current?.setMood(moodColor) }, [moodColor, mode])
    useEffect(() => { hRef.current?.setIntensity(intensity) }, [intensity, mode])
    useEffect(() => { hRef.current?.setSats(btcChg, ethChg) }, [btcChg, ethChg, mode])
    const firstPulse = useRef(true)
    useEffect(() => {
        if (firstPulse.current) { firstPulse.current = false; return }
        hRef.current?.pulse()
    }, [pulseKey])

    if (mode === 'fluid') return <TheOrbFluid mood={mood} intensity={intensity} />

    return (
        <div ref={rootRef} data-orb="reactor" style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', borderRadius: 'inherit', background: 'radial-gradient(120% 120% at 50% 42%, #0b1426 0%, #05070d 72%)' }}>
            <canvas ref={canvasRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
            <div style={{
                position: 'absolute', bottom: '6%', left: '50%', transform: 'translateX(-50%)',
                color: moodColor, fontWeight: 700, letterSpacing: '0.28em', fontSize: '0.82rem',
                textShadow: `0 0 14px ${moodColor}aa, 0 2px 6px rgba(0,0,0,0.7)`, textTransform: 'uppercase',
                pointerEvents: 'none', userSelect: 'none',
            }}>
                {mood}
            </div>
        </div>
    )
}
