// [b500] Lista OBSERVE → TRANSCEND din imaginea ARES PRIME, facuta reala.
// Fiecare rand = o valoare masurata de serverul ARES (GET /api/ares/state, citit la 8 s):
//  OBSERVE   — piata vine: varsta ultimului ciclu (b499: se calculeaza si cu ARES oprit)
//  ANALYZE   — confidence-ul calculat din piata in acel ciclu
//  EXECUTE   — poate ARES deschide? OFF / KILL / READY / N OPEN
//  ADAPT     — starea motorului (se schimba dupa pierderi/castiguri; starile de aparare = avertisment)
//  EVOLVE    — cate tranzactii a invatat + win rate pe ultimele 10
//  TRANSCEND — cat e peste/sub planul misiunii (traiectoria)
// Fara date proaspete nu se arata cifre (nimic inventat).

export type StageTone = 'on' | 'off' | 'warn' | 'bad'
export interface StageRow { key: string; value: string; tone: StageTone; title: string }

const FRESH_MS = 3 * 60_000
const DEFENSIVE = new Set(['FRUSTRATED', 'DEFENSIVE', 'REVENGE_GUARD'])

function age(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return s + 's'
  const m = Math.round(s / 60)
  return m < 60 ? m + 'm' : Math.round(m / 60) + 'h'
}

export function aresStages(
  srv: any,
  ctl: { aresActive: boolean; killSwitch: boolean; openCount: number },
  now: number = Date.now(),
): StageRow[] {
  const dec = srv && srv.lastDecision
  const eng = (srv && srv.engine) || {}
  const traj = (srv && srv.trajectory) || {}
  const ts = Number(dec && dec.ts)
  const has = Number.isFinite(ts) && ts > 0
  const fresh = has && now - ts <= FRESH_MS

  const observe: StageRow = !has
    ? { key: 'OBSERVE', value: 'NO DATA', tone: 'off', title: 'No market cycle from the ARES server yet.' }
    : fresh
      ? { key: 'OBSERVE', value: 'LIVE ' + age(now - ts), tone: 'on', title: 'BTC market read by the ARES server, last cycle ' + age(now - ts) + ' ago.' }
      : { key: 'OBSERVE', value: 'STALE ' + age(now - ts), tone: 'off', title: 'Last market cycle is old — the server is not feeding ARES right now.' }

  const conf = Math.round(Number(dec && dec.confidence))
  const analyze: StageRow = fresh && Number.isFinite(conf)
    ? { key: 'ANALYZE', value: conf + '%', tone: 'on', title: 'Confidence computed from the market this cycle (regime, confluence, trajectory, win rate).' }
    : { key: 'ANALYZE', value: '—', tone: 'off', title: 'No fresh analysis.' }

  const execute: StageRow = ctl.killSwitch
    ? { key: 'EXECUTE', value: 'KILL', tone: 'bad', title: 'ARES is hard-stopped (KILL).' }
    : !ctl.aresActive
      ? { key: 'EXECUTE', value: 'OFF', tone: 'off', title: 'ARES is OFF — it watches the market but does not trade.' }
      : ctl.openCount > 0
        ? { key: 'EXECUTE', value: ctl.openCount + ' OPEN', tone: 'on', title: 'ARES has open positions.' }
        : { key: 'EXECUTE', value: 'READY', tone: 'on', title: 'ARES is ON and will enter when the checks pass.' }

  const stateId = String((dec && dec.stateId) || '')
  const adapt: StageRow = !stateId
    ? { key: 'ADAPT', value: '—', tone: 'off', title: 'No engine state yet.' }
    : { key: 'ADAPT', value: stateId.replace(/_/g, ' '), tone: DEFENSIVE.has(stateId) ? 'warn' : 'on', title: 'Engine state — changes after wins and losses.' }

  const n = Math.max(0, Math.round(Number(eng.totalTrades) || 0))
  const wr = Number(eng.winRate10)
  const evolve: StageRow = n > 0
    ? { key: 'EVOLVE', value: n + ' T' + (Number.isFinite(wr) ? ' · ' + Math.round(wr) + '%' : ''), tone: 'on', title: n + ' trades learned; win rate on the last 10.' }
    : { key: 'EVOLVE', value: '0 T', tone: 'off', title: 'No ARES trades to learn from yet.' }

  const d = Number(traj.delta)
  const transcend: StageRow = !Number.isFinite(d)
    ? { key: 'TRANSCEND', value: '—', tone: 'off', title: 'No mission trajectory yet.' }
    : { key: 'TRANSCEND', value: (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(1) + '%', tone: d > 0 ? 'on' : d < 0 ? 'bad' : 'off', title: 'Ahead (+) or behind (−) the mission plan.' }

  return [observe, analyze, execute, adapt, evolve, transcend]
}
