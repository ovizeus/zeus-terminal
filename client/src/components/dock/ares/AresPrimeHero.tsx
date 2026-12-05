import { memo, useMemo } from 'react'
import { useAresStore } from '../../../stores/aresStore'
import { useAresSafetyActions, useAresWalletActions } from './useAresActions'
import { LockGlyph } from '../../../grid/gridLock'
import './aresPrime.css'
import { aresStages } from './aresStages'

// [b489] Antetul paginii ARES pe imaginea aleasa de operator („ARES PRIME", 1024×1536).
// Din imagine s-au STERS valorile pictate (portofel, incredere, PnL, starea, colturile din dreapta);
// in locul lor stau butoanele si valorile NOASTRE, la aceleasi pozitii (procente din imagine).
// Logica butoanelor e cea din useAresActions — aceeasi ca in coloanele vechi.

const BASE = import.meta.env.BASE_URL || '/app/'
const BG = BASE + 'ares/ares-prime-bg.webp'

/** PnL-ul tranzactiilor ARES inchise in ultimele 24 h (closed_at in ms sau secunde). */
export function pnl24h(journal: Array<{ pnl?: number | null; closed_at?: number | null }>, now: number = Date.now()): number {
  const from = now - 24 * 3600 * 1000
  let sum = 0
  for (const r of journal || []) {
    let t = Number(r && r.closed_at)
    if (!Number.isFinite(t) || t <= 0) continue
    if (t < 1e12) t *= 1000
    const p = Number(r.pnl)
    if (t >= from && Number.isFinite(p)) sum += p
  }
  return Math.round(sum * 100) / 100
}

const money = (v: number) => '$' + (v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const AresPrimeHero = memo(function AresPrimeHero() {
  const conf = useAresStore((s) => s.ui.confidence)
  const core = useAresStore((s) => s.ui.core)
  const journal = useAresStore((s) => s.journal)
  const srv = useAresStore((s) => s.srv)
  const openCount = useAresStore((s) => (s.ui.positions || []).length)
  const { realOptIn, killSwitch, aresActive, toggleActive, toggleOptIn, toggleKill, gridLocked } = useAresSafetyActions()
  const { wallet, realBalance, onReal, addFunds, withdrawFunds, wdDisabled } = useAresWalletActions()

  const pnl = useMemo(() => pnl24h(journal as any[]), [journal])
  const confPct = Math.max(0, Math.min(100, Math.round(Number(conf) || 0)))
  const balance = onReal ? realBalance : wallet.balance
  // [b500] lista OBSERVE → TRANSCEND din poza, cu valorile reale ale serverului ARES
  const stages = aresStages(srv, { aresActive, killSwitch, openCount })
  const analyzeOn = stages[1].tone === 'on'

  return (
    <div className="ap-hero" style={{ backgroundImage: `url(${BG})`, ['--ap-core' as any]: core.color || '#00d9ff' }}>
      {/* [b500] colt stanga sus: OBSERVE → TRANSCEND, reale (peste textul pictat) */}
      <div className="ap-stages" data-testid="ap-stages" aria-label="ARES pipeline">
        {stages.map((r) => (
          <div key={r.key} className={'ap-stage ' + r.tone} title={r.title}>
            <i /><span>{r.key}</span><b>{r.value}</b>
          </div>
        ))}
        <div className="ap-stage-bar" title="Confidence"><s style={{ width: (analyzeOn ? confPct : 0) + '%' }} /></div>
      </div>

      {/* colt dreapta sus: comutatoarele reale ARES / REAL / KILL (in poza: AUTOTRADE / REAL MODE / SERVER) */}
      <div className="ap-switches" role="group" aria-label="ARES controls">
        <button id="ares-active-btn" className={'ap-sw' + (aresActive ? ' on' : '')} onClick={toggleActive}
          title={aresActive ? 'ARES is ACTIVE — only ARES trades this account (AutoTrade is paused). Tap to turn OFF.' : 'Activate ARES — stops AutoTrade/Brain/ML on this account so only ARES trades.'}>
          <i /><span>{gridLocked && <LockGlyph testId="ares-grid-lock" />}ARES</span><b data-testid="ap-st-ares">{aresActive ? 'ON' : gridLocked ? 'LOCKED' : 'OFF'}</b>
        </button>
        <button id="ares-real-optin-btn" className={'ap-sw' + (realOptIn ? ' on' : '')} onClick={toggleOptIn}
          title={realOptIn ? 'ARES is authorized to trade your REAL money. Tap to revoke.' : 'Authorize ARES to trade your REAL money (capped 2% / 5x).'}>
          <i /><span>REAL</span><b data-testid="ap-st-real">{realOptIn ? 'ON' : 'OFF'}</b>
        </button>
        <button id="ares-kill-btn" className={'ap-sw ap-kill' + (killSwitch ? ' on' : '')} onClick={toggleKill}
          title={killSwitch ? 'ARES is hard-stopped. Tap to re-enable.' : 'Emergency stop — halt all ARES trading.'}>
          <i /><span>KILL</span><b data-testid="ap-st-kill">{killSwitch ? 'STOPPED' : 'OFF'}</b>
        </button>
      </div>

      {/* pastila de sub „MARKET INTELLIGENCE CORE": starea reala a nucleului ARES */}
      <div className="ap-pill" data-testid="ap-core">{core.label || '—'}</div>

      {/* caseta WALLET (eticheta si iconita sunt din poza) */}
      <div id="ares-wallet-balance" className="ap-val ap-wallet" data-testid="ap-wallet"
        title={onReal ? 'Live balance read from the exchange (real account)' : 'Virtual wallet (testnet/demo)'}>{money(balance)}</div>
      <div className="ap-wallet-btns">
        <button id="ares-wallet-add-btn" className="ap-chip" onClick={addFunds}>+ ADD</button>
        <button id="ares-wallet-withdraw-btn" className="ap-chip ap-chip-red" onClick={withdrawFunds} disabled={wdDisabled}
          title={wdDisabled ? 'Withdraw disabled while positions are active' : 'Withdraw from the ARES wallet'}>− WITHDRAW</button>
      </div>

      {/* inelul CONFIDENCE */}
      <div className="ap-val ap-conf" data-testid="ap-conf">{confPct}%</div>

      {/* caseta PNL (24H) */}
      <div className={'ap-val ap-pnl' + (pnl < 0 ? ' neg' : '')} data-testid="ap-pnl">{(pnl >= 0 ? '+' : '−') + money(Math.abs(pnl))}</div>
      <div className="ap-sub ap-sub-pnl">{onReal ? 'REAL' : 'TESTNET / DEMO'}</div>
    </div>
  )
})
