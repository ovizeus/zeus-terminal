// Zeus Terminal — Market Radar panel (Phase 11.4.2)
//
// Consumes useMarketRadarStore (green / red FIFO queues) and renders two
// horizontally-scrolling marquee bands beneath the chart. Each band is a
// self-looping CSS keyframe track; we duplicate the pill list inline so the
// scroll appears seamless without JS animation work.
//
// Interaction:
//   - Click pill → switchWLSymbol(ev.symbol) → drives the chart/kline WS
//     exactly like the Watchlist bar (and mirrors patch({symbol}) into the
//     market store so the active-row highlight updates).
//   - Hover band → CSS pauses animation-play-state on the track.
//   - Footer badge "updated Xs ago" re-renders every 1s via a tick state.
//
// Labeling:
//   Title is explicit: "TOP 300 BINANCE USDT · 24h VOL" — the universe is a
//   liquidity ranking (Binance futures USDT perpetuals by 24h quoteVolume),
//   NOT a global market-cap snapshot. We keep that wording honest at all
//   times so users don't conflate radar hits with mcap moves.

import { useEffect, useRef, useState } from 'react'
import { useMarketRadarStore } from '../../stores/marketRadarStore'
import { useMarketStore } from '../../stores'
import { switchWLSymbol } from '../../services/symbols'
import type { RadarEvent, RadarCategory } from '../../types'
import './MarketRadar.css'

// ── Category presentation ──────────────────────────────────────────────
// icon + compact label for each category. Icons are unicode glyphs so no
// extra asset pipeline is needed.

const CATEGORY_META: Record<RadarCategory, { icon: string; label: string }> = {
    spike1h:        { icon: '▲', label: '1h spike' },
    dump1h:         { icon: '▼', label: '1h dump' },
    spike4h:        { icon: '▲', label: '4h spike' },
    dump4h:         { icon: '▼', label: '4h dump' },
    spike24h:       { icon: '▲', label: '24h spike' },
    dump24h:        { icon: '▼', label: '24h dump' },
    volSpike:       { icon: '⚡', label: 'vol spike' },
    rankUp:         { icon: '↑', label: 'rank up' },
    rankDown:       { icon: '↓', label: 'rank down' },
    newTop300:      { icon: '★', label: 'new TOP 300' },
    exitTop300:     { icon: '✖', label: 'exit TOP 300' },
    fundingExtreme: { icon: '₿', label: 'funding' },
    oiSurge:        { icon: '◉', label: 'OI surge' },
    liqLong:        { icon: '💥', label: 'long liq' },
    liqShort:       { icon: '💥', label: 'short liq' },
}

// ── Formatters ─────────────────────────────────────────────────────────
// Small, defensive, no dependencies. Every caller passes number|null|undef.

function fmtPct(n: number | null | undefined, digits = 2): string | null {
    if (n === null || n === undefined || !isFinite(n)) return null
    const s = (n >= 0 ? '+' : '') + n.toFixed(digits) + '%'
    return s
}

function fmtRatio(n: number | null | undefined): string | null {
    if (n === null || n === undefined || !isFinite(n)) return null
    return n.toFixed(2) + 'x'
}

function fmtNotional(n: number | null | undefined): string | null {
    if (n === null || n === undefined || !isFinite(n) || n <= 0) return null
    if (n >= 1_000_000) return '$' + (n / 1_000_000).toFixed(2) + 'M'
    if (n >= 1_000) return '$' + (n / 1_000).toFixed(1) + 'K'
    return '$' + n.toFixed(0)
}

function fmtFunding(n: number | null | undefined): string | null {
    // Binance fundingRate is a fraction per 8h (e.g. 0.0005 = 0.05%).
    if (n === null || n === undefined || !isFinite(n)) return null
    const pct = n * 100
    return (pct >= 0 ? '+' : '') + pct.toFixed(3) + '%'
}

function shortSym(sym: string): string {
    return sym.endsWith('USDT') ? sym.slice(0, -4) : sym
}

function secondsAgo(ts: number, now: number): number {
    return Math.max(0, Math.floor((now - ts) / 1000))
}

// ── Pill ───────────────────────────────────────────────────────────────

interface PillProps {
    ev: RadarEvent
    now: number
    onClick: (sym: string) => void
}

function Pill({ ev, now, onClick }: PillProps) {
    const meta = CATEGORY_META[ev.category]
    if (!meta) return null

    // Halo for freshly-minted TOP 300 entries (first 10s since emit).
    const isNewHalo = ev.category === 'newTop300' && (now - ev.ts) < 10_000

    const changePctStr = fmtPct(ev.changePct)
    const volRatioStr  = fmtRatio(ev.volRatio)
    const fundingStr   = ev.category === 'fundingExtreme' ? fmtFunding(ev.fundingRate) : null
    const oiStr        = ev.category === 'oiSurge' ? fmtPct(ev.oiChangePct, 1) : null
    const notionalStr  = (ev.category === 'liqLong' || ev.category === 'liqShort') ? fmtNotional(ev.notional) : null
    const btcDeltaStr  = fmtPct(ev.btcDelta, 1)
    const showBtcRel   = btcDeltaStr !== null && typeof ev.btcDelta === 'number' && Math.abs(ev.btcDelta) >= 0.5

    // Rank shift label: "+42 → #137" for rankUp, etc. Only render if we have
    // both prev and current ranks, otherwise suppress (noisy).
    let rankStr: string | null = null
    if (ev.category === 'rankUp' || ev.category === 'rankDown' || ev.category === 'newTop300' || ev.category === 'exitTop300') {
        if (typeof ev.rank === 'number' && ev.rank > 0) {
            rankStr = '#' + ev.rank
            if (typeof ev.rankPrev === 'number' && ev.rankPrev > 0) {
                rankStr = '#' + ev.rankPrev + '→#' + ev.rank
            }
        }
    }

    const streak = typeof ev.streakCount === 'number' && ev.streakCount >= 2 ? ev.streakCount : null

    return (
        <button
            type="button"
            className={`mr-pill${isNewHalo ? ' mr-halo' : ''}`}
            onClick={() => onClick(ev.symbol)}
            title={`${ev.symbol} • ${meta.label} • ${secondsAgo(ev.ts, now)}s ago`}
        >
            <span className="mr-pill-icon">{meta.icon}</span>
            <span className="mr-pill-sym">{shortSym(ev.symbol)}</span>
            <span className="mr-pill-cat">{meta.label}</span>
            {changePctStr && <span className="mr-pill-chg">{changePctStr}</span>}
            {volRatioStr && <span className="mr-pill-vol">vol {volRatioStr}</span>}
            {rankStr && <span className="mr-pill-rank">{rankStr}</span>}
            {fundingStr && <span className="mr-pill-funding">fr {fundingStr}</span>}
            {oiStr && <span className="mr-pill-oi">oi {oiStr}</span>}
            {notionalStr && <span className="mr-pill-liq">{notionalStr}</span>}
            {showBtcRel && <span className="mr-pill-btc">BTC {btcDeltaStr}</span>}
            {streak && <span className="mr-pill-streak">×{streak}</span>}
        </button>
    )
}

// ── Band ───────────────────────────────────────────────────────────────
// [b505] Varianta B (aleasa de operator, 5 dec): PAGINI in loc de banda care curge.
// Banda veche (rAF, b83) muta textul cadru cu cadru pe firul principal; cand telefonul era ocupat
// (chart, indicatori, ICHNOS) sarea cadre → „se cam blocheaza si revin". Acum cate N monede stau pe
// loc (N dupa latime, ~3 pe telefon) si la PAGE_MS vin urmatoarele N, cu o alunecare scurta.
// Fara miscare continua nu are ce sacada. Toate monedele trec prin fata, pe rand.
// Revenire la banda: tag pre-b505 / /root/bak-b488/pre-b505/.

export const PAGE_MS = 3500
const SLOT_PX = 150 // o bulina intreaga (simbol + % + ×N) ~140 px; telefon → 2 pe rand

/** Cate monede incap pe un rand (telefon 2, ecran lat mai multe). Latime necunoscuta → 2. */
export function perPageFor(widthPx: number): number {
    if (!(widthPx > 0)) return 2
    return Math.max(2, Math.min(8, Math.floor(widthPx / SLOT_PX)))
}

/** Pagina `idx` (se intoarce la inceput dupa ultima). */
export function radarPage<T>(events: T[], idx: number, perPage: number): T[] {
    if (!events.length || perPage <= 0) return []
    const pages = Math.ceil(events.length / perPage)
    const p = ((idx % pages) + pages) % pages
    return events.slice(p * perPage, p * perPage + perPage)
}

interface BandProps {
    color: 'green' | 'red'
    events: RadarEvent[]
    now: number
    onPillClick: (sym: string) => void
    /** decalaj ca randurile sa nu se schimbe in acelasi timp */
    delayMs?: number
}

function Band({ color, events, now, onPillClick, delayMs = 0 }: BandProps) {
    const bandRef = useRef<HTMLDivElement>(null)
    const pausedRef = useRef(false)
    const [perPage, setPerPage] = useState(2)
    const [page, setPage] = useState(0)
    const hasEvents = events.length > 0
    const pages = hasEvents ? Math.ceil(events.length / perPage) : 0

    // latimea randului → cate incap
    useEffect(() => {
        const el = bandRef.current
        if (!el) return
        const upd = () => setPerPage(perPageFor(el.clientWidth))
        upd()
        let ro: ResizeObserver | null = null
        try { ro = new ResizeObserver(upd); ro.observe(el) } catch { ro = null }
        return () => { if (ro) ro.disconnect() }
    }, [hasEvents])

    // schimbarea paginii; se opreste cat degetul/mouse-ul sta pe rand
    useEffect(() => {
        if (pages <= 1) return
        let iv: ReturnType<typeof setInterval> | null = null
        const t = setTimeout(() => {
            iv = setInterval(() => {
                if (pausedRef.current || (typeof document !== 'undefined' && document.hidden)) return
                setPage((p) => p + 1)
            }, PAGE_MS)
        }, delayMs)
        return () => { clearTimeout(t); if (iv) clearInterval(iv) }
    }, [pages, delayMs])

    // Idle state — show a quiet scanning message so the band never looks
    // broken when the server hasn't fired anything yet.
    if (!hasEvents) {
        return (
            <div className={`mr-band mr-band--${color} mr-band--idle`}>
                <span className="mr-idle">
                    {color === 'green' ? 'No bullish hits yet — scanning Binance liquidity universe…'
                                       : 'No bearish hits yet — scanning Binance liquidity universe…'}
                </span>
            </div>
        )
    }

    const pIdx = pages > 0 ? ((page % pages) + pages) % pages : 0
    const shown = radarPage(events, pIdx, perPage)

    return (
        <div ref={bandRef} className={`mr-band mr-band--${color} mr-band--paged`}
            onMouseEnter={() => { pausedRef.current = true }} onMouseLeave={() => { pausedRef.current = false }}
            onTouchStart={() => { pausedRef.current = true }} onTouchEnd={() => { setTimeout(() => { pausedRef.current = false }, 2500) }}>
            <div className="mr-page" key={pIdx + ':' + perPage} style={{ ['--mr-per' as any]: perPage }}>
                {shown.map((ev, i) => (
                    <Pill key={`${ev.ts}-${ev.symbol}-${ev.category}-${i}`} ev={ev} now={now} onClick={onPillClick} />
                ))}
            </div>
            {pages > 1 && (
                <div className="mr-dots" aria-hidden="true">
                    {Array.from({ length: Math.min(pages, 12) }, (_, k) => <i key={k} className={k === pIdx % 12 ? 'on' : ''} />)}
                </div>
            )}
        </div>
    )
}

// ── [b506] Varianta C: panou de aeroport ────────────────────────────────
// Ceruta de operator dupa B („pastreaza si asta si acum varianta c"). Aceleasi sloturi fixe ca la B
// (2 pe telefon), dar la fiecare PAGE_MS sloturile se rasucesc pe verticala la urmatoarea moneda
// UNUL DUPA ALTUL (FLIP_STAGGER_MS intre ele), ca un panou de plecari. Butonul ⇄ din colt alege B/C.

export const FLIP_STAGGER_MS = 220
export type RadarStyle = 'flip' | 'pages'
export function radarStyleOf(v: string | null | undefined): RadarStyle {
    return v === 'pages' ? 'pages' : 'flip'
}

function FlipBand({ color, events, now, onPillClick, delayMs = 0 }: BandProps) {
    const bandRef = useRef<HTMLDivElement>(null)
    const pausedRef = useRef(false)
    const [perPage, setPerPage] = useState(2)
    const [slotPage, setSlotPage] = useState<number[]>([])
    const hasEvents = events.length > 0
    const pages = hasEvents ? Math.ceil(events.length / perPage) : 0

    useEffect(() => {
        const el = bandRef.current
        if (!el) return
        const upd = () => setPerPage(perPageFor(el.clientWidth))
        upd()
        let ro: ResizeObserver | null = null
        try { ro = new ResizeObserver(upd); ro.observe(el) } catch { ro = null }
        return () => { if (ro) ro.disconnect() }
    }, [hasEvents])

    useEffect(() => {
        if (pages <= 1) return
        let iv: ReturnType<typeof setInterval> | null = null
        const timers: ReturnType<typeof setTimeout>[] = []
        let p = 0
        const t = setTimeout(() => {
            iv = setInterval(() => {
                if (pausedRef.current || (typeof document !== 'undefined' && document.hidden)) return
                p += 1
                const target = p
                for (let k = 0; k < perPage; k++) {
                    const set = () => setSlotPage((prev) => { const n = prev.slice(); n[k] = target; return n })
                    if (k === 0) set(); else timers.push(setTimeout(set, k * FLIP_STAGGER_MS))
                }
            }, PAGE_MS)
        }, delayMs)
        return () => { clearTimeout(t); if (iv) clearInterval(iv); timers.forEach(clearTimeout) }
    }, [pages, perPage, delayMs])

    if (!hasEvents) {
        return (
            <div className={`mr-band mr-band--${color} mr-band--idle`}>
                <span className="mr-idle">
                    {color === 'green' ? 'No bullish hits yet — scanning Binance liquidity universe…'
                                       : 'No bearish hits yet — scanning Binance liquidity universe…'}
                </span>
            </div>
        )
    }

    const slots = Array.from({ length: perPage }, (_, k) => {
        const sp = slotPage[k] || 0
        const page = radarPage(events, sp, perPage)
        return { k, sp, ev: page[k] as RadarEvent | undefined }
    })
    const curPage = pages > 0 ? (((slotPage[0] || 0) % pages) + pages) % pages : 0

    return (
        <div ref={bandRef} className={`mr-band mr-band--${color} mr-band--paged mr-band--flip`}
            onMouseEnter={() => { pausedRef.current = true }} onMouseLeave={() => { pausedRef.current = false }}
            onTouchStart={() => { pausedRef.current = true }} onTouchEnd={() => { setTimeout(() => { pausedRef.current = false }, 2500) }}>
            <div className="mr-board" style={{ ['--mr-per' as any]: perPage }}>
                {slots.map(({ k, sp, ev }) => (
                    <div className="mr-slot" key={k}>
                        <div className="mr-flip" key={sp + ':' + (ev ? ev.symbol + ev.ts : 'x')}>
                            {ev ? <Pill ev={ev} now={now} onClick={onPillClick} /> : <span className="mr-slot-empty" />}
                        </div>
                    </div>
                ))}
            </div>
            {pages > 1 && (
                <div className="mr-dots" aria-hidden="true">
                    {Array.from({ length: Math.min(pages, 12) }, (_, k) => <i key={k} className={k === curPage % 12 ? 'on' : ''} />)}
                </div>
            )}
        </div>
    )
}

// ── Root component ─────────────────────────────────────────────────────

export function MarketRadar() {
    const green = useMarketRadarStore((s) => s.green)
    const red = useMarketRadarStore((s) => s.red)
    const lastEventTs = useMarketRadarStore((s) => s.lastEventTs)
    const source = useMarketRadarStore((s) => s.source)
    const patch = useMarketStore((s) => s.patch)
    // [b506] B (pagini) sau C (panou de aeroport); implicit C; alegerea ramane salvata
    const [style, setStyle] = useState<RadarStyle>(() => { try { return radarStyleOf(localStorage.getItem('zeus_radar_style')) } catch { return 'flip' } })
    const toggleStyle = () => setStyle((cur) => {
        const next: RadarStyle = cur === 'flip' ? 'pages' : 'flip'
        try { localStorage.setItem('zeus_radar_style', next) } catch { /* */ }
        return next
    })
    const B = style === 'flip' ? FlipBand : Band

    // 1s tick drives the "updated Xs ago" badge and the 10s NEW halo decay.
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(id)
    }, [])

    function onPillClick(sym: string) {
        try { patch({ symbol: sym }) } catch { /* defensive */ }
        try { if (typeof switchWLSymbol === 'function') switchWLSymbol(sym) } catch { /* defensive */ }
    }

    const ageLabel = lastEventTs > 0
        ? `updated ${secondsAgo(lastEventTs, now)}s ago`
        : 'awaiting first event'

    return (
        <section id="market-radar" className="mr-root" aria-label="Market Radar">
            <header className="mr-head">
                <span className="mr-title">📡 TOP 300 {(source || 'binance').toUpperCase()} USDT · 24h VOL</span>
                <span className="mr-head-r">
                    <span className={`mr-age${lastEventTs === 0 ? ' mr-age--idle' : ''}`}>{ageLabel}</span>
                    <button type="button" className="mr-style-btn" onClick={toggleStyle} aria-label="Switch radar style"
                        title={style === 'flip' ? 'Board style — tap for pages' : 'Pages style — tap for board'}>⇄</button>
                </span>
            </header>
            <B key={'g' + style} color="green" events={green} now={now} onPillClick={onPillClick} />
            <B key={'r' + style} color="red" events={red} now={now} onPillClick={onPillClick} delayMs={PAGE_MS / 2} />
        </section>
    )
}
