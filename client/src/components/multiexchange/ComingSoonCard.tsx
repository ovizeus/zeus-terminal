interface Props {
  label: string
  /** [2026-06-06] Optional — operator removed launch dates from the cards;
   *  plain "COMING SOON" only. Kept for flexibility if ever needed again. */
  phase?: string
}

export function ComingSoonCard({ label, phase }: Props) {
  return (
    <div
      data-testid={`coming-soon-card-${label.toLowerCase()}`}
      className="multi-exchange-card multi-exchange-card-coming-soon zx-card3d"
      style={{
        background: 'linear-gradient(180deg, #fbbf240d 0%, #161d33 24%, #0f1528 72%, #0a0f1e 100%)',
        border: '1px dashed #fbbf2466',
        borderRadius: '12px',
        height: '100%',
        minHeight: '128px',
        boxSizing: 'border-box',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,.07), inset 0 -2px 0 rgba(0,0,0,.45), 0 5px 0 #070b16, 0 9px 18px rgba(0,0,0,.5)',
        padding: '14px',
        cursor: 'not-allowed',
        opacity: 0.6,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'repeating-linear-gradient(45deg, transparent 0, transparent 8px, #fbbf2408 8px, #fbbf2408 12px)',
          pointerEvents: 'none',
        }}
      />
      <div style={{ position: 'relative', zIndex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
          <span style={{ fontFamily: 'Orbitron, sans-serif', fontWeight: 700, fontSize: '14px', letterSpacing: '2px', color: '#94a3b8' }}>
            {label}
          </span>
          <span style={{ fontFamily: 'Orbitron, sans-serif', fontWeight: 600, fontSize: '10px', letterSpacing: '1px', color: '#fbbf24' }}>
            ◌ COMING SOON
          </span>
        </div>
        {phase ? (
          <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '11px', color: '#fbbf24cc', lineHeight: '1.6' }}>
            {phase}
          </div>
        ) : null}
      </div>
    </div>
  )
}
