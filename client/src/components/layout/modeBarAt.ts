// [2026-11-28] Starea AutoTrade in bara EXECUTION MODE (cerut de operator).
// Punctul era mov fix. Acum: VERDE cand AT are pozitii deschise in modul curent (cu „AUTOTRADE ON"
// mic langa), ROSU cand nu are, cu starea AT scrisa langa. Aceeasi regula pe DEMO / TESTNET / REAL.
// Pozitiile se citesc ca in dock (useDockLinkState): `TP.demoPositions` / `TP.livePositions`, `autoTrade`.
import { useEffect, useState } from 'react'
import { useATStore } from '../../stores'

export type AtBarState = { tone: 'on' | 'off'; text: string }

export function atBarState(o: { enabled: boolean; killed: boolean; positions: any[] }): AtBarState {
  let n = 0
  if (Array.isArray(o.positions)) for (const p of o.positions) if (p && !p.closed && p.autoTrade) n++
  if (n > 0) return { tone: 'on', text: `AUTOTRADE ON · ${n} OPEN` }
  if (o.killed) return { tone: 'off', text: 'AUTOTRADE KILL SWITCH' }
  return { tone: 'off', text: o.enabled ? 'AUTOTRADE ON · NO POSITIONS' : 'AUTOTRADE OFF' }
}

/** Hook: recalculeaza la schimbarea pozitiilor / starii AT si, ca plasa, la 3 s. */
export function useAtBarState(): AtBarState {
  const enabled = useATStore((s) => s.enabled)
  const killed = useATStore((s) => s.killTriggered)
  const mode = useATStore((s) => s.mode)
  const [positions, setPositions] = useState<any[]>([])
  useEffect(() => {
    const read = () => {
      try {
        const TP = (window as any).TP || {}
        const arr = (mode === 'live' ? TP.livePositions : TP.demoPositions) || []
        setPositions(Array.isArray(arr) ? arr.slice() : [])
      } catch (_) { /* */ }
    }
    read()
    window.addEventListener('zeus:positionsChanged', read)
    window.addEventListener('zeus:atStateChanged', read)
    const iv = setInterval(read, 3000)
    return () => {
      window.removeEventListener('zeus:positionsChanged', read)
      window.removeEventListener('zeus:atStateChanged', read)
      clearInterval(iv)
    }
  }, [mode])
  return atBarState({ enabled: !!enabled, killed: !!killed, positions })
}
