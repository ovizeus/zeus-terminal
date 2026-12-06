import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  defaultsFor, stepRange, runSimulation, fetchSuggestion, chartPaths, stoppedLabel,
  fmtUsdt, fmtPrice, fmtPct, MAKER_FEE, HISTORY_DAYS,
  fetchBots, startBot, stopBot, stopReasonLabel, fmtRuntime, ENV_NAME,
  type GridEnv, type EnvAvail,
  type GridForm, type SimResult, type Direction, type Spacing, type BotSummary, type BotFill,
} from '../../grid/gridSim'
import '../../styles/gridBot.css'
import { useGridLock, gridStartLock, patchGridLock, LockGlyph } from '../../grid/gridLock'
import { appConfirm } from '../common/confirmDialog'
import { useAresStore } from '../../stores/aresStore'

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

function Results({ r, onClose }: { r: SimResult; onClose: () => void }) {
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
          {/* [b516] fara "/ year": extrapolarea pe un an din cateva zile inducea in eroare (ex. -1373%) */}
          <span>in {r.days} {r.days === 1 ? 'day' : 'days'}</span>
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
      {/* [b530] cerut de operator: rezultatul simularii se inchide de aici */}
      <button type="button" className="zg-btn zg-btn-sec zg-close-sim" onClick={onClose}>Close simulation</button>
    </section>
  )
}


// ── [b510] botul pe DEMO ─────────────────────────────────────────────────────
function BotCard({ b, fills, onStop, busy }: { b: BotSummary; fills: BotFill[]; onStop: (mode: 'cancel' | 'close') => void; busy: boolean }) {
  const [asking, setAsking] = useState(false)
  const live = b.status === 'running'
  const real = b.env === 'testnet' || b.env === 'live'
  const tone = b.netPnl >= 0 ? 'up' : 'dn'
  const dir = b.params.direction[0].toUpperCase() + b.params.direction.slice(1)
  const cells: [string, string, string?][] = [
    ['Grid profit', fmtUsdt(b.gridProfit), b.gridProfit >= 0 ? 'up' : 'dn'],
    ['Fees paid', '−' + b.fees.toFixed(2) + ' USDT', 'dn'],
    [live || b.stopReason === 'manual_cancel' ? 'Open P&L' : 'Closed P&L', fmtUsdt(live || b.stopReason === 'manual_cancel' ? b.unrealized : b.closePnl), (live || b.stopReason === 'manual_cancel' ? b.unrealized : b.closePnl) >= 0 ? 'up' : 'dn'],
    ['Position', (b.position > 0 ? 'Long ' : b.position < 0 ? 'Short ' : '') + (b.position === 0 ? 'Flat' : Math.abs(b.position).toPrecision(3))],
  ]
  return (
    <section className={'zg-bot ' + (live ? 'zg-bot-live' : 'zg-bot-done')}>
      <div className="zg-bot-top">
        <span className={'zg-bot-state' + (live ? ' on' : '')}><i />{live ? 'RUNNING' : 'STOPPED'} · {ENV_NAME[b.env] || 'DEMO'}</span>
        <span className="zg-bot-age">{live ? fmtRuntime(Date.now() - b.createdAt) : stopReasonLabel(b.stopReason)}</span>
      </div>
      <div className="zg-bot-cfg">{b.symbol} · {dir} · {fmtPrice(b.params.lower)} – {fmtPrice(b.params.upper)} · {b.params.grids} grids · {b.params.investment} USDT × {b.params.leverage}x</div>
      <div className={'zg-hero ' + tone}>
        <div className="zg-hero-l">
          <span className="zg-hero-k">Bot result · {b.cycles} cycles</span>
          <strong>{fmtUsdt(b.netPnl)}</strong>
        </div>
        <div className="zg-hero-r">
          <b>{fmtPct(b.netPct)}</b>
          <span>price {fmtPrice(b.markPrice)}</span>
        </div>
      </div>
      <div className="zg-cells">
        {cells.map(([k, v, t]) => <div key={k} className="zg-cell"><span>{k}</span><b className={t || ''}>{v}</b></div>)}
      </div>
      {real && (live || b.holding) && (
        <div className="zg-bot-exch">
          {live && <>{b.placedOrders ?? 0} orders on Binance</>}
          {!live && b.holding && <>Position still open on Binance</>}
          {(b.protections || []).map((t) => <span key={t.key}> · {t.key === 'stopLoss' ? 'stop-loss' : 'take-profit'} {fmtPrice(t.price)} on Binance</span>)}
        </div>
      )}
      {live && (
        <div className="zg-bot-orders">
          Waiting orders: {b.buyOrders.length} buy · {b.sellOrders.length} sell
          {b.buyOrders.length > 0 && <> · next buy <b className="up">{fmtPrice(Math.max(...b.buyOrders.slice(0, 200)))}</b></>}
          {b.sellOrders.length > 0 && <> · next sell <b className="dn">{fmtPrice(Math.min(...b.sellOrders.slice(0, 200)))}</b></>}
        </div>
      )}
      {fills.length > 0 && (
        <div className="zg-fills">
          <div className="zg-fills-h">Latest fills</div>
          {fills.slice(0, 12).map((f, i) => (
            <div key={i} className="zg-fill">
              <span className="zg-fill-t">{new Date(f.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
              <span className={'zg-fill-a ' + (f.action === 'buy' ? 'up' : 'dn')}>{f.kind === 'fill' ? (f.action || '').toUpperCase() : f.kind.replace('_', ' ').toUpperCase()}</span>
              <span className="zg-fill-p">{fmtPrice(f.price)}</span>
              <span className={'zg-fill-r ' + ((f.pnl || 0) > 0 ? 'up' : (f.pnl || 0) < 0 ? 'dn' : '')}>{f.pnl ? fmtUsdt(f.pnl) : 'opened'}</span>
            </div>
          ))}
        </div>
      )}
      {live && !asking && (
        <button type="button" className="zg-btn zg-btn-stop" onClick={() => setAsking(true)} disabled={busy}>Stop bot</button>
      )}
      {live && asking && (
        <div className="zg-confirm" role="dialog" aria-label="Stop the bot">
          <p>How do you want to stop it?</p>
          <button type="button" className="zg-btn" onClick={() => { setAsking(false); onStop('cancel') }} disabled={busy}>{real ? 'Cancel orders, keep position' : 'Cancel orders only'}</button>
          <small>{real ? `The position stays open on Binance with its stop-loss. Manual orders on ${b.symbol} stay locked until it is closed.` : 'The position stays open (virtual) at the stop price.'}</small>
          <button type="button" className="zg-btn zg-btn-stop" onClick={() => { setAsking(false); onStop('close') }} disabled={busy}>Cancel orders &amp; close position</button>
          <small>{real ? 'Closes the position at market price on Binance.' : 'Closes everything at market price.'}</small>
          <button type="button" className="zg-link" onClick={() => setAsking(false)}>Keep it running</button>
        </div>
      )}
      {/* [b529] nota „The bot runs on the server…" de sub Stop scoasa — cerut de operator (e de la sine inteles) */}
    </section>
  )
}

function BotSection({ form, formOk }: { form: () => GridForm | null; formOk: boolean }) {
  const [bots, setBots] = useState<BotSummary[] | null>(null)
  const [fills, setFills] = useState<BotFill[]>([])
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // [b514] unde ruleaza botul: DEMO / TESTNET / LIVE (cele indisponibile au lacat si motiv)
  const [env, setEnv] = useState<GridEnv>('demo')
  const [envs, setEnvs] = useState<EnvAvail>({ demo: { ok: true }, testnet: { ok: false }, live: { ok: false } })
  const [realOk, setRealOk] = useState(false)
  const picked = useRef(false)
  const ref = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const r = await fetchBots()
    if (r) {
      setBots(r.bots); setFills(r.fills); setEnvs(r.envs)
      // prima incarcare: daca un bot ruleaza deja, arata mediul lui
      if (!picked.current) {
        picked.current = true
        const run = r.bots.find((b) => b.status === 'running')
        if (run) setEnv(run.env)
      }
      // [b511] lacatele AT/ARES se actualizeaza imediat, nu la urmatoarea sincronizare AT
      // [b514] si botii opriti care inca tin pozitia pe bursa
      patchGridLock({ running: r.bots.filter((b) => b.status === 'running' || b.holding).map((b) => ({ id: b.id, env: b.env, symbol: b.symbol })) })
    }
  }, [])

  useEffect(() => {
    load()
    const iv = setInterval(() => {
      const el = ref.current
      // doar cand panoul se vede si aplicatia e in fata
      if (!el || document.hidden || el.getClientRects().length === 0) return
      load()
    }, 10000)
    return () => clearInterval(iv)
  }, [load])

  const running = bots?.find((b) => b.status === 'running' && b.env === env) || null
  const lockState = useGridLock()
  // [b513] ARES nu vine prin sincronizarea AT → il luam din aresStore (sursa lui reala)
  const aresOn = useAresStore((st) => st.aresActive === true)
  const startLock = gridStartLock(env, { ...lockState, aresActive: lockState.aresActive || aresOn })
  const last = running || bots?.find((b) => b.env === env) || null
  const E = ENV_NAME[env]
  const f = form()

  async function doStart() {
    const fm = form()
    if (!fm) return
    setBusy(true); setErr('')
    const r = await startBot(fm, env)
    setBusy(false); setAsking(false)
    if (!r.ok) { setErr(r.error); return }
    await load()
  }
  async function doStop(mode: 'cancel' | 'close') {
    if (!running) return
    setBusy(true); setErr('')
    const r = await stopBot(running.id, mode)
    setBusy(false)
    if (!r.ok) { setErr(r.error); return }
    await load()
  }

  return (
    <div className="zg-botsec" ref={ref}>
      <div className="zg-envs" role="group" aria-label="Where the bot runs">
        {(['demo', 'testnet', 'live'] as GridEnv[]).map((e) => {
          const a = envs[e]
          const loading = bots === null && e !== 'demo' // pana raspunde serverul nu stim daca e liber
          return (
            <button key={e} type="button" className={'zg-env' + (env === e ? ' on' : '') + (a.ok ? '' : ' off')} aria-pressed={env === e} disabled={loading}
              onClick={() => {
                if (!a.ok) { void appConfirm({ title: `${ENV_NAME[e]} is locked`, body: a.reason || 'Not available yet.', tone: 'info', confirmLabel: 'OK', cancelLabel: 'Close' }); return }
                setEnv(e); setAsking(false); setErr(''); setRealOk(false)
              }}>
              {!a.ok && !loading && <LockGlyph testId="env-lock" />}{ENV_NAME[e]}
            </button>
          )
        })}
      </div>
      {last && <BotCard b={last} fills={last.id === bots?.[0]?.id ? fills : []} onStop={doStop} busy={busy} />}
      {!running && bots !== null && !asking && (
        <button type="button" className={'zg-btn zg-btn-go zg-start' + (startLock ? ' zg-locked' : '')} onClick={() => {
          setErr('')
          if (startLock) { void appConfirm({ title: startLock.title, body: startLock.body, tone: 'info', confirmLabel: 'OK', cancelLabel: 'Close' }); return }
          if (!formOk) { setErr('Set the price range first, or tap Suggest range'); return }
          setAsking(true)
        }} disabled={busy}>{startLock && <LockGlyph testId="grid-start-lock" />}Start on {E}</button>
      )}
      {!running && asking && f && (
        <div className="zg-confirm" role="dialog" aria-label="Start the bot">
          <p><b>Start Zeus Grid on {E}?</b></p>
          <ul>
            <li>{f.symbol} · {f.direction} · {fmtPrice(f.lower)} – {fmtPrice(f.upper)} · {f.grids} grids ({f.spacing === 'geometric' ? 'equal %' : 'equal $'})</li>
            <li>{f.investment} USDT × {f.leverage}x{f.stopLoss ? ' · stop-loss ' + fmtPrice(f.stopLoss) : ''}{f.takeProfit ? ' · take-profit ' + fmtPrice(f.takeProfit) : ''}</li>
            {env === 'demo' && <li>Virtual money — no orders reach Binance. It keeps running on the server when you close the app.</li>}
            {env === 'testnet' && <li>Places real orders on Binance TESTNET (test money) with your connected key: an opening trade, a stop on Binance, then one order per grid. It keeps running on the server when you close the app.</li>}
            {env === 'live' && <li className="zg-warn">Places REAL orders on Binance LIVE with your real money: an opening trade, a stop on Binance, then one order per grid. Losses are real. It keeps running on the server when you close the app.</li>}
          </ul>
          {env === 'live' && (
            <label className="zg-check"><input type="checkbox" checked={realOk} onChange={(e) => setRealOk(e.target.checked)} /> I understand this trades my real money</label>
          )}
          <button type="button" className="zg-btn zg-btn-go" onClick={doStart} disabled={busy || (env === 'live' && !realOk)}>{busy ? 'Starting…' : 'Start bot'}</button>
          <button type="button" className="zg-link" onClick={() => setAsking(false)}>Not now</button>
        </div>
      )}
      {err && <div className="zg-err" role="alert">{err}</div>}
    </div>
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

  const formOf = (): GridForm | null => {
    if (d.lower.trim() === '' || d.upper.trim() === '') return null
    return {
      symbol: d.symbol, days: d.days, spacing: d.spacing, direction: d.direction,
      lower: num(d.lower), upper: num(d.upper), grids: num(d.grids),
      investment: num(d.investment), leverage: num(d.leverage),
      stopLoss: d.stopLoss.trim() === '' ? null : num(d.stopLoss),
      takeProfit: d.takeProfit.trim() === '' ? null : num(d.takeProfit),
    }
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

  // [b512] (i): ce face simulatorul si prin ce difera de bot
  function showSimInfo() {
    void appConfirm({
      title: 'What the simulator does',
      tone: 'info',
      confirmLabel: 'OK',
      cancelLabel: 'Close',
      body: 'Run simulation replays your grid on real past prices (the last 1, 7, 30 or 90 days) and shows in about a second what it would have earned or lost: grid profit, fees, open P&L, drawdown, time in range.\n\n' +
        'It places no orders and keeps nothing running — there is nothing to stop. Change the settings and run it again as often as you like.\n\n' +
        'Past results do not promise future ones: a range that worked last week can lose if the price leaves it.\n\n' +
        'To run the grid for real time, use Start on DEMO below: the bot then trades virtual money on the server, even with your phone closed, until you stop it.',
    })
  }

  return (
    <div className="zg" id="zeus-grid">
      <header className="zg-head">
        <div className="zg-title">
          <span className="zg-name">ZEUS GRID</span>
          <span className="zg-sym">{d.symbol}</span>
        </div>
        <span className="zg-badge-wrap">
          <span className="zg-badge">Simulator</span>
          <button type="button" className="zg-info" aria-label="What the simulator does" onClick={showSimInfo}>i</button>
        </span>
      </header>
      <p className="zg-lead">Test a grid on real past prices, then run it as a bot on DEMO, TESTNET or LIVE. The simulator places no orders.</p>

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

      {res && <Results r={res} onClose={() => setRes(null)} />}

      <BotSection form={formOf} formOk={d.lower.trim() !== '' && d.upper.trim() !== ''} />

      <footer className="zg-next">
        <b>One engine at a time:</b> while a grid runs, AutoTrade (on that mode) and ARES are locked, and the grid is locked while AutoTrade or ARES runs. On TESTNET/LIVE, manual orders on the grid's symbol are locked too. The kill switch cancels the grid's orders.
      </footer>
    </div>
  )
}

export default GridBotPanel
