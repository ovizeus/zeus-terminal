import { memo } from 'react'
import { useAresStore } from '../../../stores/aresStore'

// [b490] Ce arata etichetele creierului vechi (POLICY / MEMORY / VISION / SURVIVAL / EXEC si treapta
// SEED → ASCENT → SOVEREIGN), ca pastile in stilul ARES PRIME. Aceleasi date din store (ui.lobDots,
// ui.consciousnessActiveIdx) — creierul animat a fost scos fiindca bloca telefonul.

const STAGES = ['SEED', 'ASCENT', 'SOVEREIGN']

export const AresSignals = memo(function AresSignals() {
  const dots = useAresStore((s) => s.ui.lobDots)
  const idx = useAresStore((s) => s.ui.consciousnessActiveIdx)
  const stage = STAGES[Math.max(0, Math.min(STAGES.length - 1, Number(idx) || 0))]
  return (
    <div className="ap-signals" role="list" aria-label="ARES status">
      <span className="ap-signal ap-signal-stage" role="listitem" data-level="ok">
        <i />{stage}
      </span>
      {(dots || []).map((d) => (
        <span key={d.id} className="ap-signal" role="listitem" data-level={d.level} style={{ ['--ap-dot' as any]: d.color }}>
          <i />{d.text}
        </span>
      ))}
    </div>
  )
})
