import { useEffect, useState } from 'react'
import { wsService } from '../../services/ws'
import { useAdminStore } from '../../stores/adminStore'
import { useSupportStore } from '../../stores/supportStore'
import { GROUPS, actionCounts, visibleNav } from './adminNav'
import { useAuthStore } from '../../stores/authStore'

/**
 * [2026-11-06] Admin launcher.
 *
 * The sections used to live only in a narrow strip you had to scroll before
 * you could see what was there. This puts all of them on one screen as tiles.
 * Opening a tile shows exactly the section that existed before — nothing
 * inside any of them changed.
 *
 * The tiles carry the outstanding counts, which is the part that earns the
 * page: the question someone opens Admin to answer is "where is work waiting",
 * and that was previously hidden inside a strip.
 */
export function AdminHome() {
  // [2026-11-27] staff vede doar secțiunile permise (serverul decide oricum)
  const role = useAuthStore((s) => s.role)
  const permissions = useAuthStore((s) => s.permissions)
  const setSection = useAdminStore((s) => s.setSection)
  const users = useAdminStore((s) => s.users)
  const supportUnread = useSupportStore((s) => s.adminUnread)
  const [indicatorRequests, setIndicatorRequests] = useState(0)
  // [2026-11-07] Exchange keys whose daily check stopped succeeding. The user
  // is warned in their own screen; this is so the operator does not have to
  // read a log to learn that someone's key died months ago.
  const [staleKeys, setStaleKeys] = useState<Array<{ userId: number; email: string | null; exchange: string; days: number }>>([])

  // [2026-11-07] The server pushes `byoi.request` to admins the moment an order
  // is sent — and nobody was listening, so the push I shipped last night went
  // nowhere and the count only moved on a page load. Found by sweeping which
  // WS frame types the server emits that the client never touches.
  useEffect(() => {
    const off = wsService.subscribe((msg) => {
      if (msg && msg.type === 'byoi.request') {
        fetch('/api/byoi/admin/count', { credentials: 'same-origin' })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => { if (d && d.ok) setIndicatorRequests(d.count || 0) })
          .catch(() => { /* the badge is best-effort */ })
      }
    })
    return off
  }, [])

  useEffect(() => {
    let alive = true
    fetch('/api/byoi/admin/count', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d && d.ok) setIndicatorRequests(d.count || 0) })
      .catch(() => { /* a missing count must never keep the launcher from rendering */ })
    fetch('/api/admin/key-health', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d && d.ok) setStaleKeys(d.stale || []) })
      .catch(() => { /* same — report nothing rather than break the page */ })
    return () => { alive = false }
  }, [])

  const pendingApprovals = users.filter((u) => !u.approved && u.emailConfirmed !== false && u.role !== 'admin').length
  const counts = actionCounts({ pendingApprovals, indicatorRequests, supportUnread: supportUnread || 0 })
  const waiting = Object.values(counts).reduce<number>((a, b) => a + (b || 0), 0)

  return (
    <div className="zac-section zac-home">
      {staleKeys.length > 0 && (
        <div style={{
          marginBottom: '14px', padding: '10px 12px', borderRadius: '6px',
          background: '#ff884411', border: '1px solid #ff884433',
          color: '#ff8844', fontSize: '12px', lineHeight: 1.5,
        }}>
          ⚠ {staleKeys.length === 1 ? 'An exchange key has' : `${staleKeys.length} exchange keys have`} stopped passing the daily check:
          <div style={{ marginTop: '5px', color: '#c0d8ec', fontSize: '11px' }}>
            {staleKeys.map((k) => (
              <div key={`${k.userId}-${k.exchange}`}>
                {k.email || `user ${k.userId}`} · {k.exchange.toUpperCase()} · last succeeded {k.days} days ago
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="zac-home-lead">
        {waiting > 0
          ? <>You have <b>{waiting}</b> thing{waiting === 1 ? '' : 's'} waiting.</>
          : <>Nothing is waiting on you.</>}
      </div>

      {GROUPS.map((g) => {
        const items = visibleNav(role, permissions).filter((n) => n.group === g.id)
        if (items.length === 0) return null
        return (
          <div className="zac-home-group" key={g.id}>
            <div className="zac-home-group-label">{g.label}</div>
            <div className="zac-home-grid">
              {items.map((n) => {
                const cnt = counts[n.id]
                return (
                  <button
                    key={n.id}
                    type="button"
                    className={`zac-tile${n.wip ? ' wip' : ''}${cnt ? ' has-count' : ''}`}
                    onClick={() => setSection(n.id)}
                    aria-label={cnt ? `${n.label}, ${cnt} waiting` : n.label}
                  >
                    <span className="zac-tile-ico" aria-hidden>{n.icon}</span>
                    <span className="zac-tile-label">{n.label}</span>
                    {n.blurb && <span className="zac-tile-blurb">{n.blurb}</span>}
                    {n.wip && <span className="zac-tile-wip">WIP</span>}
                    {cnt ? <span className="zac-tile-count">{cnt > 99 ? '99+' : cnt}</span> : null}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
