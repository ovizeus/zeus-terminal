import { useEffect, useMemo, useState } from 'react'
import {
  defaultsFor, stepRange, runSimulation, fetchSuggestion, chartPaths, stoppedLabel,
  fmtUsdt, fmtPrice, fmtPct, MAKER_FEE, HISTORY_DAYS,
  type GridForm, type SimResult, type Direction, type Spacing,
} from '../../grid/gridSim'
import '../../styles/gridBot.css'

// ════════════════════════════════════════════════════════════════════════════
// [b508] ZEUS GRID — panoul (pas 1: SIMULATORUL). Cerut de operator 2026-12-05:
// „zeus grid bot, pictograma noua langa AT … cel mai profesional tool".
// Ordinea hotarata: simulator → DEMO → TESTNET → LIVE. Aici NU se pune niciun ordin.
// Regula pentru pasul 2 (scrisa in Book): pe un mediu cu grid pornit, AT si ARES au LACAT
// (si invers), cu mesaj clar la apasarea lacatului.
// ════════════════════════════════════════════════════════════════════════════

const w = window as any
function currentSymbol(): string {
  try { return String(w.S?.symbol || 'BTCUSDT').toUpperCase() } catch { return 'BTCUSDT' }
}
function currentPrice(): number {
  try { const p = Number(w.S?.price); return p > 0 ? p : 0 } catch { return 0 }
}

type Draft = Omit<GridForm, 'lower' | 'upper' | 'grids' | 'investment' | 'leverage' | 'stopLoss' | 'takeProfit'> &
  { lower: string; upper: string; grids: string; investment: string; leverage: string; stopLoss: string; takeProfit: string }

function initialDraft(): Draft {
  const p = currentPrice()
  const d = p > 0 ? defaultsFor(p) : null
  return {
    symbol: currentSymbol(), days: 7,
    lower: d ? String(d.lower) : '', upper: d ? String(d.upper) : '', grids: '20',
    spacing: 'arithmetic', direction: 'neutral',
    investment: '500', leverage: '3', stopLoss: '', takeProfit: '',
  }
}

const num = (s: string) => (s.trim() === '' ? NaN : Number(s))

function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; t: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="zg-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.v)} type="button" aria-pressed={value === o.v} className={value === o.v ? 'act' : ''} onClick={() => onChange(o.v)}>{o.t}</button>
      ))}
    </div>
  )
}

function Field({ label, value, onChange, unit, placeholder, mode = 'decimal' }: { label: string; value: string; onChange: (v: string) => void; unit?: string; placeholder?: string; mode?: 'decimal' | 'numeric' }) {
  return (
    <label className="zg-field">
      <span className="zg-field-l">{label}</span>
      <span className="zg-field-in">
        <input inputMode={mode} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value.replace(',', '.'))} />
        {unit && <em>{unit}</em>}
      </span>
    </label>
  )
}

function Chart({ r }: { r: SimResult }) {
  const W = 320, H = 150
  const c = useMemo(() => chartPaths(r.price, r.levels, r.equity, W, H), [r])
  const many = r.levels.length > 40
  return (
    <div className="zg-chart-wrap">
      <svg className="zg-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${r.symbol} price with grid levels`}>
        {c.levels.map((y, i) => {
          const edge = i === 0 || i === c.levels.length - 1
          return <line key={i} x1="0" x2={W} y1={y} y2={y} className={edge ? 'zg-lv zg-lv-edge' : 'zg-lv'} opacity={edge ? 1 : many ? 0.35 : 0.6} />
        })}
        <path d={c.price} className="zg-price" />
      </svg>
      <div className="zg-chart-cap"><span><i className="zg-key zg-key-p" />Price</span><span><i className="zg-key zg-key-l" />Grid levels ({r.levels.length})</span></div>
      <svg className="zg-chart zg-eq" viewBox={`0 0 ${W} 60`} preserveAspectRatio="none" role="img" aria-label="Equity curve">
        <path d={chartPaths(r.price, r.levels, r.equity, W, 60).equity} className={r.netPnl >= 0 ? 'zg-eqline up' : 'zg-eqline dn'} />
      </svg>
      <div className="zg-chart-cap"><span><i className={'zg-key ' + (r.netPnl >= 0 ? 'zg-key-up' : 'zg-key-dn')} />Equity</span></div>
    </div>
  )
}

function Results({ r }: { r: SimResult }) {
  const tone = r.netPnl >= 0 ? 'up' : 'dn'
  const liq = r.liquidation
  const cells: [string, string, string?][] = [
    ['Grid profit', fmtUsdt(r.gridProfit), r.gridProfit >= 0 ? 'up' : 'dn'],
    ['Fees paid', '−' + r.fees.toFixed(2) + ' USDT', 'dn'],
    [r.stopped ? 'Closed P&L' : 'Open P&L', fmtUsdt(r.stopped ? r.closePnl : r.unrealized), (r.stopped ? r.closePnl : r.unrealized) >= 0 ? 'up' : 'dn'],
    ['Completed cycles', String(r.cycles)],
    ['Max drawdown', fmtPct(-r.maxDrawdownPct, false)],
    ['Time in range', r.inRangePct.toFixed(0) + '%'],
    ['Profit per grid', fmtPct(r.netStepPct, false) + ' min'],
    ['Est. liquidation', (liq.down ? '↓ ' + fmtPrice(liq.down) : '') + (liq.down && liq.up ? '  ' : '') + (liq.up ? '↑ ' + fmtPrice(liq.up) : '') || 'None'],
  ]
  return (
    <section className="zg-res" aria-live="polite">
      <div className={'zg-hero ' + tone}>
        <div className="zg-hero-l">
          <span className="zg-hero-k">Net result · {r.days}D {r.symbol}</span>
          <strong>{fmtUsdt(r.netPnl)}</strong>
        </div>
        <div className="zg-hero-r">
          <b>{fmtPct(r.netPct)}</b>
          <span>{fmtPct(r.aprPct)} / year</span>
        </div>
      </div>
      <div className={'zg-status' + (r.stopped === 'liquidated' || r.stopped === 'stop_loss' ? ' bad' : '')}>{stoppedLabel(r.stopped)}{r.liquidatedAt ? ' at ' + fmtPrice(r.liquidatedAt) : ''}</div>
      <div className="zg-cells">
        {cells.map(([k, v, t]) => <div key={k} className="zg-cell"><span>{k}</span><b className={t || ''}>{v}</b></div>)}
      </div>
      <Chart r={r} />
      <p className="zg-foot">
        {r.candles.toLocaleString('en-US')} candles of {r.interval} up to the last full hour · fees maker {(r.makerFee * 100).toFixed(2)}% / taker {(r.takerFee * 100).toFixed(2)}%.
        Price moves inside a candle are not seen, so real bots usually complete more cycles than this.
      </p>
    </section>
  )
}

export function GridBotPanel() {
  const [d, setD] = useState<Draft>(initialDraft)
  const [busy, setBusy] = useState<'' | 'sim' | 'sug'>('')
  const [err, setErr] = useState('')
  const [res, setRes] = useState<SimResult | null>(null)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))

  // moneda urmeaza chartul (w.S.symbol); intervalul de pret al altei monede nu mai are sens
  useEffect(() => {
    const on = () => {
      const s = currentSymbol()
      setD((x) => (x.symbol === s ? x : { ...x, symbol: s, lower: '', upper: '', stopLoss: '', takeProfit: '' }))
      setRes(null); setErr('')
    }
    window.addEventListener('zeus:symbolChanged', on)
    return () => window.removeEventListener('zeus:symbolChanged', on)
  }, [])

  const step = stepRange({ lower: num(d.lower), upper: num(d.upper), grids: num(d.grids), spacing: d.spacing }, MAKER_FEE)

  async function suggest() {
    setBusy('sug'); setErr('')
    const r = await fetchSuggestion(d.symbol, d.days)
    setBusy('')
    if (!r.ok) { setErr(r.error); return }
    setD((x) => ({ ...x, lower: String(r.lower), upper: String(r.upper), grids: String(r.grids), spacing: r.spacing }))
  }

  async function run() {
    if (d.lower.trim() === '' || d.upper.trim() === '') { setErr('Set the price range first, or tap Suggest range'); return }
    setBusy('sim'); setErr('')
    const form: GridForm = {
      symbol: d.symbol, days: d.days, spacing: d.spacing, direction: d.direction,
      lower: num(d.lower), upper: num(d.upper), grids: num(d.grids),
      investment: num(d.investment), leverage: num(d.leverage),
      stopLoss: d.stopLoss.trim() === '' ? null : num(d.stopLoss),
      takeProfit: d.takeProfit.trim() === '' ? null : num(d.takeProfit),
    }
    const r = await runSimulation(form)
    setBusy('')
    if (!r.ok) { setErr(r.error); setRes(null); return }
    setRes(r)
  }

  return (
    <div className="zg" id="zeus-grid">
      <header className="zg-head">
        <div className="zg-title">
          <span className="zg-name">ZEUS GRID</span>
          <span className="zg-sym">{d.symbol}</span>
        </div>
        <span className="zg-badge">Simulator</span>
      </header>
      <p className="zg-lead">Test a grid on real past prices — no orders are placed. Running it on DEMO, TESTNET and LIVE comes next.</p>

      <div className="zg-form">
        <div className="zg-row">
          <span className="zg-row-l">History</span>
          <Seg label="History" value={d.days} onChange={(v) => set('days', v)} options={HISTORY_DAYS.map((x) => ({ v: x, t: x + 'D' }))} />
        </div>
        <div className="zg-row">
          <span className="zg-row-l">Direction</span>
          <Seg<Direction> label="Direction" value={d.direction} onChange={(v) => set('direction', v)}
            options={[{ v: 'neutral', t: 'Neutral' }, { v: 'long', t: 'Long' }, { v: 'short', t: 'Short' }]} />
        </div>
        <div className="zg-pair">
          <Field label="Lower price" value={d.lower} onChange={(v) => set('lower', v)} placeholder="e.g. 85000" />
          <Field label="Upper price" value={d.upper} onChange={(v) => set('upper', v)} placeholder="e.g. 95000" />
        </div>
        <div className="zg-pair">
          <Field label="Grids" value={d.grids} onChange={(v) => set('grids', v)} mode="numeric" placeholder="2–100" />
          <div className="zg-field">
            <span className="zg-field-l">Spacing</span>
            <Seg<Spacing> label="Spacing" value={d.spacing} onChange={(v) => set('spacing', v)} options={[{ v: 'arithmetic', t: 'Equal $' }, { v: 'geometric', t: 'Equal %' }]} />
          </div>
        </div>
        <div className="zg-pair">
          <Field label="Investment" value={d.investment} onChange={(v) => set('investment', v)} unit="USDT" />
          <Field label="Leverage" value={d.leverage} onChange={(v) => set('leverage', v)} unit="x" mode="numeric" />
        </div>
        <div className="zg-pair">
          <Field label="Stop-loss (optional)" value={d.stopLoss} onChange={(v) => set('stopLoss', v)} placeholder="Price" />
          <Field label="Take-profit (optional)" value={d.takeProfit} onChange={(v) => set('takeProfit', v)} placeholder="Price" />
        </div>
        <div className={'zg-step' + (step && step.min <= 0 ? ' bad' : '')}>
          {step
            ? (step.min <= 0
              ? 'Each step earns less than the fees — use fewer grids or a wider range'
              : 'Profit per grid after fees: ' + (Math.abs(step.max - step.min) < 0.005 ? step.min.toFixed(2) + '%' : step.min.toFixed(2) + '% – ' + step.max.toFixed(2) + '%'))
            : 'Set a range and 2–100 grids to see the profit per grid'}
        </div>
        <div className="zg-actions">
          <button type="button" className="zg-btn zg-btn-sec" onClick={suggest} disabled={!!busy}>{busy === 'sug' ? 'Reading market…' : 'Suggest range'}</button>
          <button type="button" className="zg-btn zg-btn-go" onClick={run} disabled={!!busy}>{busy === 'sim' ? 'Simulating…' : 'Run simulation'}</button>
        </div>
        {err && <div className="zg-err" role="alert">{err}</div>}
      </div>

      {res && <Results r={res} />}

      <footer className="zg-next">
        <b>Next: the bot on DEMO → TESTNET → LIVE.</b> While a grid runs on an account, AutoTrade and ARES are locked there (and the other way round), so two engines never trade the same money.
      </footer>
    </div>
  )
}

export default GridBotPanel
