// ════════════════════════════════════════════════════════════════════════════
// [b508] ZEUS GRID — partea de client a simulatorului: cererile catre server si calculele
// pentru previzualizare. Formulele de trepte sunt ACELEASI ca in server/services/grid/gridEngine.js
// (motorul adevarat ruleaza pe server; aici doar aratam dinainte castigul pe treapta).
// ════════════════════════════════════════════════════════════════════════════

export type Spacing = 'arithmetic' | 'geometric'
export type Direction = 'neutral' | 'long' | 'short'

export interface GridForm {
  symbol: string
  days: number
  lower: number
  upper: number
  grids: number
  spacing: Spacing
  direction: Direction
  investment: number
  leverage: number
  stopLoss: number | null
  takeProfit: number | null
}

export interface SimResult {
  ok: true
  symbol: string; days: number; interval: string; candles: number; from: number; to: number
  fees: number; gridProfit: number; closePnl: number; unrealized: number; netPnl: number; netPct: number; aprPct: number
  cycles: number; buys: number; sells: number; position: number
  stopped: null | 'stop_loss' | 'take_profit' | 'liquidated'; liquidatedAt: number | null
  inRangePct: number; maxDrawdownPct: number; minStepPct: number; netStepPct: number
  startPrice: number; endPrice: number; levels: number[]; qtyPerGrid: number
  liquidation: { down: number | null; up: number | null }
  makerFee: number; takerFee: number
  equity: [number, number][]
  price: [number, number, number, number][]
}

export interface Suggestion { ok: true; lower: number; upper: number; grids: number; spacing: Spacing; lastPrice: number }

export const MAKER_FEE = 0.0002
export const HISTORY_DAYS = [1, 7, 30, 90] as const

export function buildLevels(lower: number, upper: number, grids: number, spacing: Spacing): number[] {
  const out: number[] = []
  for (let i = 0; i <= grids; i++) {
    out.push(spacing === 'geometric' ? lower * Math.pow(upper / lower, i / grids) : lower + ((upper - lower) * i) / grids)
  }
  out[0] = lower; out[grids] = upper
  return out
}

/** Castigul pe o treapta (%), dupa comisionul dus-intors, cel mai mic si cel mai mare. */
export function stepRange(p: { lower: number; upper: number; grids: number; spacing: Spacing }, makerFee: number): { min: number; max: number } | null {
  if (!(p.lower > 0) || !(p.upper > p.lower) || !Number.isInteger(p.grids) || p.grids < 2 || p.grids > 100) return null
  const L = buildLevels(p.lower, p.upper, p.grids, p.spacing)
  let min = Infinity, max = -Infinity
  for (let i = 0; i < p.grids; i++) {
    const s = ((L[i + 1] - L[i]) / L[i]) * 100 - 2 * makerFee * 100
    min = Math.min(min, s); max = Math.max(max, s)
  }
  return { min, max }
}

function roundPrice(x: number): number {
  if (!(x > 0)) return x
  const d = Math.max(0, 4 - Math.floor(Math.log10(x)))
  return +x.toFixed(Math.min(8, d))
}

export function defaultsFor(price: number): Pick<GridForm, 'lower' | 'upper' | 'grids' | 'spacing' | 'direction'> {
  return { lower: roundPrice(price * 0.95), upper: roundPrice(price * 1.05), grids: 20, spacing: 'arithmetic', direction: 'neutral' }
}

export function fmtUsdt(x: number): string {
  const s = Math.abs(x).toFixed(2)
  return (x >= 0 ? '+' : '−') + s + ' USDT'
}
export function fmtPrice(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return '—'
  const d = x >= 1000 ? 1 : x >= 1 ? 4 : 6
  return x.toLocaleString('en-US', { maximumFractionDigits: d })
}
export function fmtPct(x: number, sign = true): string {
  return (sign && x >= 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(2) + '%'
}

export function stoppedLabel(s: SimResult['stopped']): string {
  if (s === 'stop_loss') return 'Closed by stop-loss'
  if (s === 'take_profit') return 'Closed by take-profit'
  if (s === 'liquidated') return 'Liquidated — margin lost'
  return 'Ran to the end'
}

/** Desenul: pretul (inchideri) cu nivelurile pe aceeasi scara + curba de capital in aceeasi cutie. */
export function chartPaths(price: [number, number, number, number][], levels: number[], equity: [number, number][], w: number, h: number) {
  const pad = 6
  let lo = Infinity, hi = -Infinity
  for (const r of price) { lo = Math.min(lo, r[3], r[1]); hi = Math.max(hi, r[2], r[1]) }
  for (const l of levels) { lo = Math.min(lo, l); hi = Math.max(hi, l) }
  if (!(hi > lo)) { hi = lo + 1 }
  const span = hi - lo
  lo -= span * 0.04; hi += span * 0.04
  const yOf = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad)
  const xOf = (i: number, n: number) => (n <= 1 ? 0 : (i / (n - 1)) * w)
  const line = (pts: number[], y: (v: number) => number) => pts.map((v, i) => (i ? 'L' : 'M') + xOf(i, pts.length).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ')
  const pricePath = line(price.map((r) => r[1]), yOf)
  let eLo = Infinity, eHi = -Infinity
  for (const e of equity) { eLo = Math.min(eLo, e[1]); eHi = Math.max(eHi, e[1]) }
  if (!(eHi > eLo)) { eHi = eLo + 1 }
  const eY = (v: number) => pad + (1 - (v - eLo) / (eHi - eLo)) * (h - 2 * pad)
  return { price: pricePath, levels: levels.map(yOf), equity: line(equity.map((e) => e[1]), eY), yOf }
}

async function readJson(r: Response): Promise<any> {
  try { return await r.json() } catch { return { ok: false, error: 'Server error (' + r.status + ')' } }
}

export async function runSimulation(form: GridForm): Promise<SimResult | { ok: false; error: string }> {
  try {
    const r = await fetch('/api/grid/simulate', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Zeus-Request': '1' },
      body: JSON.stringify(form),
    })
    const j = await readJson(r)
    if (!j || j.ok !== true) return { ok: false, error: (j && j.error) || 'Simulation failed' }
    return j as SimResult
  } catch {
    return { ok: false, error: 'No connection to the server' }
  }
}

export async function fetchSuggestion(symbol: string, days: number): Promise<Suggestion | { ok: false; error: string }> {
  try {
    const r = await fetch('/api/grid/suggest?symbol=' + encodeURIComponent(symbol) + '&days=' + days, { credentials: 'same-origin' })
    const j = await readJson(r)
    if (!j || j.ok !== true) return { ok: false, error: (j && j.error) || 'No suggestion' }
    return j as Suggestion
  } catch {
    return { ok: false, error: 'No connection to the server' }
  }
}

// ── [b510] botul pe DEMO (pe server) ─────────────────────────────────────────
export interface BotSummary {
  id: number; env: 'demo' | 'testnet' | 'live'; symbol: string; status: 'running' | 'stopped'
  stopReason: null | 'stop_loss' | 'take_profit' | 'liquidated' | 'manual_close' | 'manual_cancel' | 'kill_switch' | 'closed_on_exchange' | 'start_failed'
  params: { lower: number; upper: number; grids: number; spacing: Spacing; direction: Direction; investment: number; leverage: number; stopLoss: number | null; takeProfit: number | null }
  startPrice: number; markPrice: number; levels: number[]; qtyPerGrid: number
  gridProfit: number; closePnl: number; fees: number; unrealized: number; netPnl: number; netPct: number
  cycles: number; buys: number; sells: number; position: number
  buyOrders: number[]; sellOrders: number[]
  createdAt: number; stoppedAt: number | null; lastCandleTs: number
  /** [b514] pe bursa: oprit cu pozitia lasata deschisa (cu STOP-ul ei) */
  holding?: boolean
  /** [b514] cate ordine are acum pe Binance */
  placedOrders?: number | null
  /** [b514] STOP-urile de pe Binance */
  protections?: { key: 'stopLoss' | 'takeProfit'; price: number }[]
}
export type GridEnv = 'demo' | 'testnet' | 'live'
export type EnvAvail = Record<GridEnv, { ok: boolean; reason?: string }>
export const ENV_NAME: Record<GridEnv, string> = { demo: 'DEMO', testnet: 'TESTNET', live: 'LIVE' }
export interface BotFill { ts: number; kind: string; grid: number | null; action: 'buy' | 'sell' | null; price: number; qty: number | null; pnl: number | null; fee: number | null }

async function post(url: string, body: unknown): Promise<any> {
  try {
    const r = await fetch(url, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Zeus-Request': '1' },
      body: JSON.stringify(body),
    })
    return await readJson(r)
  } catch {
    return { ok: false, error: 'No connection to the server' }
  }
}

export async function fetchBots(): Promise<{ bots: BotSummary[]; fills: BotFill[]; envs: EnvAvail } | null> {
  try {
    const r = await fetch('/api/grid/bots', { credentials: 'same-origin' })
    const j = await readJson(r)
    if (!j || j.ok !== true) return null
    const envs: EnvAvail = j.envs && typeof j.envs === 'object'
      ? { demo: { ok: true }, testnet: j.envs.testnet || { ok: false }, live: j.envs.live || { ok: false } }
      : { demo: { ok: true }, testnet: { ok: false }, live: { ok: false } }
    return { bots: Array.isArray(j.bots) ? j.bots : [], fills: Array.isArray(j.fills) ? j.fills : [], envs }
  } catch {
    return null
  }
}
export async function startBot(form: GridForm, env: GridEnv = 'demo'): Promise<{ ok: true } | { ok: false; error: string }> {
  const j = await post('/api/grid/bots/start', { env, ...form })
  return j && j.ok === true ? { ok: true } : { ok: false, error: (j && j.error) || 'Could not start the bot' }
}
export async function stopBot(id: number, mode: 'cancel' | 'close'): Promise<{ ok: true } | { ok: false; error: string }> {
  const j = await post('/api/grid/bots/' + id + '/stop', { mode })
  return j && j.ok === true ? { ok: true } : { ok: false, error: (j && j.error) || 'Could not stop the bot' }
}

export function stopReasonLabel(r: BotSummary['stopReason']): string {
  switch (r) {
    case 'stop_loss': return 'Stopped by stop-loss'
    case 'take_profit': return 'Stopped by take-profit'
    case 'liquidated': return 'Liquidated — margin lost'
    case 'manual_close': return 'Stopped by you — position closed'
    case 'manual_cancel': return 'Stopped by you — orders cancelled, position left open'
    case 'kill_switch': return 'Stopped by the kill switch — orders cancelled'
    case 'closed_on_exchange': return 'Position closed on Binance (stop, take-profit, liquidation or by hand) — grid stopped'
    case 'start_failed': return 'The grid did not start — Binance refused an order, nothing was left open'
    default: return 'Stopped'
  }
}
export function fmtRuntime(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60000))
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${mm}m` : `${mm}m`
}
