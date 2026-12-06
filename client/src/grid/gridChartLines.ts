// ════════════════════════════════════════════════════════════════════════════
// [b515] Treptele lui Zeus Grid pe CHART (livrarea 3, cerut de operator).
// Cand un bot ruleaza (sau tine pozitia) pe moneda din chart: ordinele care asteapta —
// cumparari verde, vanzari rosu (punctate), marginile intervalului (cyan) si SL/TP.
// Pe axa doar ce conteaza: intervalul, SL/TP si cel mai apropiat ordin de fiecare parte.
// Seria chartului se SCHIMBA cand schimbi tipul de lumanari (lectia b306–b311: aliasul vechi
// ramane pe seria moarta) → la fiecare trecere comparam seria si redesenam pe cea noua.
// Datele: GET /api/grid/bots cel mult o data la 15 s si DOAR cand un grid ruleaza pe moneda chartului.
// ════════════════════════════════════════════════════════════════════════════
import { useGridLock } from './gridLock'
import { fetchBots, type BotSummary } from './gridSim'

const w = window as any

export type GLineKind = 'buy' | 'sell' | 'range' | 'sl' | 'tp'
export interface GLine { key: string; kind: GLineKind; price: number; color: string; style: number; width: number; axis: boolean; title: string }

const C = { buy: '#19e08a', sell: '#ff4d6d', range: '#00d4ff', sl: '#ff9f43', tp: '#ffd36b' }
// lightweight-charts LineStyle: 0 Solid, 1 Dotted, 2 Dashed
const DASHED = 2, DOTTED = 1, SOLID = 0

function _max(a: number[]): number | null { let m: number | null = null; for (const x of a) if (m === null || x > m) m = x; return m }
function _min(a: number[]): number | null { let m: number | null = null; for (const x of a) if (m === null || x < m) m = x; return m }

type BotLike = Pick<BotSummary, 'status' | 'buyOrders' | 'sellOrders'> & { holding?: boolean; params: { lower: number; upper: number; stopLoss: number | null; takeProfit: number | null } }

/** Liniile pentru un bot (pur, testat). */
export function gridLinesFor(b: BotLike): GLine[] {
  const live = b.status === 'running'
  const out: GLine[] = []
  if (live) {
    const nb = _max(b.buyOrders || []), ns = _min(b.sellOrders || [])
    for (const p of b.buyOrders || []) out.push({ key: 'buy:' + p, kind: 'buy', price: p, color: C.buy + '99', style: DASHED, width: 1, axis: p === nb, title: p === nb ? 'GRID BUY' : '' })
    for (const p of b.sellOrders || []) out.push({ key: 'sell:' + p, kind: 'sell', price: p, color: C.sell + '99', style: DASHED, width: 1, axis: p === ns, title: p === ns ? 'GRID SELL' : '' })
    out.push({ key: 'range:' + b.params.lower, kind: 'range', price: b.params.lower, color: C.range + 'cc', style: SOLID, width: 1, axis: true, title: 'GRID LOW' })
    out.push({ key: 'range:' + b.params.upper, kind: 'range', price: b.params.upper, color: C.range + 'cc', style: SOLID, width: 1, axis: true, title: 'GRID HIGH' })
  }
  if (live || b.holding) {
    if (b.params.stopLoss != null) out.push({ key: 'sl', kind: 'sl', price: b.params.stopLoss, color: C.sl, style: DOTTED, width: 2, axis: true, title: 'GRID SL' })
    if (b.params.takeProfit != null) out.push({ key: 'tp', kind: 'tp', price: b.params.takeProfit, color: C.tp, style: DOTTED, width: 2, axis: true, title: 'GRID TP' })
  }
  return out
}

export interface GLineState { series: any; map: Map<string, { line: any; sig: string }> }
const _sig = (l: GLine) => `${l.price}|${l.color}|${l.style}|${l.width}|${l.axis}|${l.title}`

/** Pune pe `series` exact liniile cerute: adauga ce lipseste, scoate ce nu mai e, nu atinge ce e la fel. */
export function syncGridLines(st: GLineState, series: any, lines: GLine[]): void {
  if (st.series !== series) {
    if (st.series) for (const v of st.map.values()) { try { st.series.removePriceLine(v.line) } catch (_) { /* seria veche poate fi deja scoasa */ } }
    st.map.clear()
    st.series = series
  }
  if (!series) return
  const want = new Map(lines.map((l) => [l.key, l]))
  for (const [k, v] of st.map) {
    const l = want.get(k)
    if (!l || _sig(l) !== v.sig) { try { series.removePriceLine(v.line) } catch (_) { /* */ } st.map.delete(k) }
  }
  for (const l of lines) {
    if (st.map.has(l.key)) continue
    try {
      const line = series.createPriceLine({ price: l.price, color: l.color, lineWidth: l.width, lineStyle: l.style, axisLabelVisible: l.axis, title: l.title })
      st.map.set(l.key, { line, sig: _sig(l) })
    } catch (_) { /* */ }
  }
}

// ── [b522] caseta „GRID BOT RUNNING" sus in dreapta pe chart (cerut de operator) ──
// Bec verde care pulseaza (CSS in styles/gridBadge.css, merge si cu „reduce motion" — b513).
// Sta in #mc, la stanga axei de preturi (axW = latimea ei), deasupra etichetelor de pe axa.
const ENV_TXT: Record<string, string> = { demo: 'DEMO', testnet: 'TESTNET', live: 'LIVE' }
export function syncGridBadge(b: { status: string; env?: string; holding?: boolean } | null, axW: number): void {
  const host = document.getElementById('mc')
  const old = document.getElementById('zgChartBadge')
  if (!host || !b || !(b.status === 'running' || b.holding)) { if (old) old.remove(); return }
  const hold = b.status !== 'running'
  const txt = (hold ? 'GRID HOLDING' : 'GRID BOT RUNNING') + ' · ' + (ENV_TXT[String(b.env)] || 'DEMO')
  let el = old
  if (!el) {
    el = document.createElement('div')
    el.id = 'zgChartBadge'
    el.setAttribute('role', 'status')
    el.innerHTML = '<i class="zgcb-dot" aria-hidden="true"></i><span class="zgcb-txt"></span>'
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative'
    host.appendChild(el)
  }
  const t = el.querySelector('.zgcb-txt') as HTMLElement
  if (t.textContent !== txt) t.textContent = txt
  el.classList.toggle('hold', hold)
  el.classList.toggle('live', b.env === 'live')
  el.style.right = (Math.max(0, Math.round(axW)) + 8) + 'px'
}

function _axisW(): number {
  try { return Number(w.mainChart && w.mainChart.priceScale('right').width()) || 64 } catch (_) { return 64 }
}

// ── bucla de pe chart ──────────────────────────────────────────────────────
let _timer: ReturnType<typeof setInterval> | null = null
const _st: GLineState = { series: null, map: new Map() }
let _cache: { at: number; bots: BotSummary[] } = { at: 0, bots: [] }
let _busy = false

async function _pass(): Promise<void> {
  if (_busy) return
  _busy = true
  try {
    const series = w.cSeries
    const sym = String((w.S && w.S.symbol) || '').toUpperCase()
    const on = useGridLock.getState().running.some((r) => r.symbol === sym)
    if (!series || !on) { syncGridLines(_st, series || null, []); syncGridBadge(null, 0); return }
    if (Date.now() - _cache.at > 15000) {
      const r = await fetchBots()
      if (r) _cache = { at: Date.now(), bots: r.bots }
    }
    const b = _cache.bots.find((x) => x.symbol === sym && (x.status === 'running' || x.holding))
    syncGridLines(_st, w.cSeries, b ? gridLinesFor(b) : [])
    syncGridBadge(b || null, _axisW())
  } finally { _busy = false }
}

export function startGridChartLines(): void {
  if (_timer) return
  _timer = setInterval(() => { void _pass() }, 4000)
  void _pass()
}
