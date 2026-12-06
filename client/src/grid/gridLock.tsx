import { create } from 'zustand'

// ════════════════════════════════════════════════════════════════════════════
// [b511] LACATELE Zeus Grid pe ecran (cerute de operator 2026-12-05).
// Serverul le aplica oricum (serverAT.toggleActive → GRID_RUNNING, /api/ares/active → 409,
// /api/grid/bots/start → AT_ACTIVE / ARES_ACTIVE / KILL_ACTIVE); aici doar le aratam DINAINTE,
// cu lacat pe buton si un mesaj care spune DE CE si CE faci. Textele = cele de pe server.
// Starea vine din sincronizarea AT (core/state.ts: gridRunning, atActiveDemo/Live, ares, killActive)
// si din panoul Zeus Grid (imediat dupa Start/Stop).
// ════════════════════════════════════════════════════════════════════════════

export interface GridRun { id: number; env: 'demo' | 'testnet' | 'live' | string; symbol: string }
interface GridLockState {
  running: GridRun[]
  atDemo: boolean
  atLive: boolean
  aresActive: boolean
  killActive: boolean
}
export const useGridLock = create<GridLockState>(() => ({ running: [], atDemo: false, atLive: false, aresActive: false, killActive: false }))

export function patchGridLock(p: Partial<GridLockState>): void {
  const cur = useGridLock.getState()
  const changed = (Object.keys(p) as (keyof GridLockState)[]).some((k) => JSON.stringify(cur[k]) !== JSON.stringify(p[k]))
  if (changed) useGridLock.setState(p)
}

const envName = (e: string) => (e === 'demo' ? 'DEMO' : e === 'testnet' ? 'TESTNET' : 'LIVE')
const ENVS_OF_MODE: Record<'demo' | 'live', string[]> = { demo: ['demo'], live: ['testnet', 'live'] }

export interface LockMsg { title: string; body: string }

/** AT pe `mode` are lacat? (un grid ruleaza pe acel mediu) */
export function atLockFor(mode: 'demo' | 'live' | string, s: GridLockState = useGridLock.getState()): LockMsg | null {
  const envs = ENVS_OF_MODE[mode === 'live' ? 'live' : 'demo']
  const b = s.running.find((r) => envs.includes(r.env))
  if (!b) return null
  const E = envName(b.env)
  return {
    title: 'AutoTrade is locked',
    body: `Zeus Grid is running on ${b.symbol} (${E}). AutoTrade is locked on ${E} while the grid runs, so two engines never trade the same money.\n\nTo use AutoTrade here, stop the grid in Zeus Grid.`,
  }
}

/** ARES are lacat? (un grid ruleaza pe cont — ARES e pe tot contul) */
export function aresLock(s: GridLockState = useGridLock.getState()): LockMsg | null {
  const b = s.running[0]
  if (!b) return null
  return {
    title: 'ARES is locked',
    body: `Zeus Grid is running on ${b.symbol} (${envName(b.env)}). ARES is locked while a grid runs on this account, so two engines never trade the same money.\n\nStop the grid in Zeus Grid, then turn ARES on.`,
  }
}

/** Start-ul grid-ului pe `env` are lacat? */
export function gridStartLock(env: string, s: GridLockState = useGridLock.getState()): LockMsg | null {
  const title = 'Zeus Grid is locked'
  if (s.killActive) return { title, body: 'The kill switch is active on this account.\n\nReset it in AutoTrade before starting a grid.' }
  if (s.aresActive) return { title, body: 'ARES is ON for this account, so Zeus Grid is locked — two engines would trade the same money.\n\nTurn ARES OFF first (ARES panel), then start the grid.' }
  const armed = env === 'demo' ? s.atDemo : s.atLive
  if (armed) return { title, body: `AutoTrade is armed on ${envName(env)}, so Zeus Grid is locked there — two engines would trade the same money.\n\nDisarm AutoTrade first (AutoTrade → Disarm), then start the grid.` }
  return null
}

/** Lacatul mic de pe butoane. */
export function LockGlyph({ testId }: { testId?: string }) {
  return (
    <svg data-testid={testId} className="zg-lock" viewBox="0 0 16 16" width="12" height="12" aria-label="Locked" role="img"
      style={{ verticalAlign: '-1px', marginRight: 5, flex: '0 0 auto' }}>
      <rect x="3" y="7" width="10" height="7.5" rx="1.6" fill="currentColor" opacity=".9" />
      <path d="M5.2 7V5.2a2.8 2.8 0 015.6 0V7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

/** Avertisment in Manual Trade: pe One-way bursa tine O pozitie pe moneda → se amesteca cu a grid-ului. */
export function GridManualWarning({ symbol, mode }: { symbol: string; mode: 'demo' | 'live' | string }) {
  const running = useGridLock((s) => s.running)
  const envs = ENVS_OF_MODE[mode === 'live' ? 'live' : 'demo']
  const b = running.find((r) => envs.includes(r.env) && r.symbol === String(symbol || '').toUpperCase())
  if (!b) return null
  return (
    <div role="note" data-testid="grid-manual-warn" style={{
      margin: '6px 12px', padding: '7px 9px', borderRadius: 8, fontSize: 11, lineHeight: 1.4,
      color: '#ffd36b', background: 'rgba(255,211,107,.07)', border: '1px solid rgba(255,211,107,.3)',
    }}>
      {b.env === 'demo'
        ? <>Zeus Grid is running on {b.symbol} ({envName(b.env)}). A manual trade on {b.symbol} mixes with the grid&apos;s position — one position per symbol on the exchange.</>
        : <>Zeus Grid holds {b.symbol} on Binance ({envName(b.env)}). Manual orders on {b.symbol} are locked while the grid runs or keeps its position — stop the grid in Zeus Grid to trade it by hand.</>}
    </div>
  )
}
