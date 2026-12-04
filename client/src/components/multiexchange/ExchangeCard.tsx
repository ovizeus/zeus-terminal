import type { ExchangeAccount } from '../../stores/multiExchangeStore'
import { verificationAge } from './verificationAge'

// [P7a.2] 'switchable' = connected but not the active exchange → offer one-click Switch.
// 'blocked' retained for back-compat but no longer produced (multi-connect replaced it).
export type CardStatus = 'active' | 'inactive' | 'blocked' | 'switchable'

interface Props {
  id: string
  label: string
  status: CardStatus
  account?: ExchangeAccount
  blockedMessage?: string
  onClick: (id: string) => void
  onSwitch?: (id: string) => void
}

const ACCENT: Record<string, string> = {
  binance: '#f0c040',
  bybit: '#aa44ff',
  gate: '#2f7bff', // [b483]
}

export function ExchangeCard({ id, label, status, account, blockedMessage, onClick, onSwitch }: Props) {
  const accent = ACCENT[id] || '#00d4ff'
  // [P7a.2] active + switchable + inactive cards open the detail view on click.
  const isClickable = status === 'active' || status === 'inactive' || status === 'switchable'

  const borderColor =
    status === 'active' ? accent :
    status === 'switchable' ? `${accent}` :
    status === 'blocked' ? '#ff8844' :
    '#1f2937'

  const statusLabel =
    status === 'active' ? 'ACTIVE' :
    status === 'switchable' ? 'CONNECTED' :
    status === 'blocked' ? 'BLOCKED' :
    'INACTIVE'

  const statusColor =
    status === 'active' ? '#00d97a' :
    status === 'switchable' ? '#00d4ff' :
    status === 'blocked' ? '#ff8844' :
    '#6b7280'

  return (
    <div
      data-testid={`exchange-card-${id}`}
      className={`multi-exchange-card multi-exchange-card-${status} zx-card3d`}
      role="button"
      tabIndex={isClickable ? 0 : -1}
      aria-disabled={!isClickable}
      onKeyDown={(e) => {
        if (isClickable && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onClick(id)
        }
      }}
      style={{
        // [b482] placa 3D: lumina de sus, umbra jos, muchie interioara
        background: `linear-gradient(180deg, ${accent}14 0%, #17203a 22%, #10172a 70%, #0b1020 100%)`,
        border: `1px solid ${borderColor}${status === 'active' ? '' : '55'}`,
        borderRadius: '12px',
        ['--zx-acc' as any]: accent,
        height: '100%',
        minHeight: '128px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        padding: '14px',
        cursor: isClickable ? 'pointer' : 'not-allowed',
        opacity: status === 'blocked' ? 0.75 : 1,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,.10), inset 0 -2px 0 rgba(0,0,0,.45), 0 6px 0 #070b16, 0 10px 22px rgba(0,0,0,.55)${status === 'active' ? `, 0 0 22px ${accent}33` : ''}`,
        transition: 'transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease',
      }}
      onClick={() => { if (isClickable) onClick(id) }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
        <span style={{ fontFamily: 'Orbitron, sans-serif', fontWeight: 700, fontSize: '14px', letterSpacing: '2px', color: accent }}>
          {label}
        </span>
        <span style={{ fontFamily: 'Orbitron, sans-serif', fontWeight: 600, fontSize: '10px', letterSpacing: '1px', color: statusColor }}>
          {status === 'active' ? '● ' : status === 'switchable' ? '◆ ' : status === 'blocked' ? '🔒 ' : '○ '}
          {statusLabel}
        </span>
        {/* [2026-11-07] Visible without opening the card. A key whose daily
            check stopped succeeding looked identical to a healthy one here,
            and the only warning went to a log and an optional Telegram. */}
        {account && verificationAge(account.lastVerified).stale && (
          <span
            data-testid={`exchange-card-${id}-stale`}
            title="The daily key check has not succeeded recently — the keys may have expired"
            style={{ marginLeft: '6px', fontSize: '10px', color: '#ff8844', fontWeight: 700 }}
          >⚠ KEY</span>
        )}
      </div>

      {(status === 'active' || status === 'switchable') && account && (
        <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '11px', color: '#94a3b8', lineHeight: '1.7' }}>
          <div>Mode &nbsp;&nbsp; <span style={{ color: '#f0f4f8' }}>{account.mode.toUpperCase()}</span></div>
          <div>Key &nbsp;&nbsp;&nbsp; <span style={{ color: '#f0f4f8' }}>{account.maskedKey}</span></div>
          <div>Balance &nbsp;<span style={{ color: '#00d97a' }}>${(account.balance || 0).toFixed(2)}</span></div>
        </div>
      )}

      {status === 'switchable' && <div style={{ minHeight: '10px', flex: '1 0 10px' }} />}
      {status === 'switchable' && (
        <button
          data-testid={`exchange-switch-${id}`}
          className="zx-btn3d"
          onClick={(e) => { e.stopPropagation(); onSwitch?.(id) }}
          style={{
            marginTop: 'auto', width: '100%', padding: '8px', // [b484] jos pe card, aliniat pe toate
            background: 'transparent', border: `1px solid ${accent}`, borderRadius: '4px',
            color: accent, fontFamily: 'Orbitron, sans-serif', fontWeight: 700, fontSize: '11px',
            letterSpacing: '1px', cursor: 'pointer',
          }}
        >
          ⇄ SWITCH TO {label}
        </button>
      )}

      {status === 'inactive' && (
        <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '11px', color: '#6b7280', lineHeight: '1.6' }}>
          No API credentials configured. Click to add.
        </div>
      )}

      {status === 'blocked' && (
        <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '11px', color: '#ff8844', lineHeight: '1.6' }}>
          {blockedMessage || 'Blocked by mutual exclusion policy.'}
        </div>
      )}
    </div>
  )
}
