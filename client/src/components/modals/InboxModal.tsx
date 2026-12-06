// [2026-12-04] b471 — fereastra plicului: noutăți, anunțuri, mesaje despre cont, răspunsuri de la suport.
// Aspect „institutional" (cerut de operator): antet cu numar de necitite si „Mark all read", filtre
// segmentate, lista ca intr-un client de mesagerie, text lung strans cu „Show more".
import { useEffect, useMemo, useState } from 'react'
import { ModalOverlay } from './ModalOverlay'
import { useInboxStore, inboxWhen, type InboxItem } from '../../stores/inboxStore'
import { useUiStore } from '../../stores'

interface Props { visible: boolean; onClose: () => void }

type Filter = 'all' | 'update' | 'announcement' | 'account' | 'support'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'update', label: 'Updates' },
  { id: 'announcement', label: 'Notices' },
  { id: 'account', label: 'Account' },
  { id: 'support', label: 'Support' },
]
const KIND_LABEL: Record<string, string> = {
  update: 'Product update',
  announcement: 'Notice',
  account: 'Account',
  support: 'Support',
}
const LINK_LABEL: Record<string, string> = {
  support: 'Open support',
  journal: 'Open journal',
  settings: 'Open settings',
  news: 'Open market news',
  markets: 'Open global markets',
}
const LONG = 220

function KindIcon({ kind }: { kind: string }) {
  const p = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  if (kind === 'update') return <svg {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" /></svg>
  if (kind === 'announcement') return <svg {...p}><path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1z" /><path d="M16 9a3 3 0 0 1 0 6" /></svg>
  if (kind === 'support') return <svg {...p}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
  return <svg {...p}><path d="M12 2l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V5l7-3z" /></svg>
}

function Item({ m, onGo, onRead, onDelete }: { m: InboxItem; onGo: (m: InboxItem) => void; onRead: (id: number) => void; onDelete: (id: number) => void }) {
  const [open, setOpen] = useState(false)
  const long = m.body.length > LONG
  const body = long && !open ? m.body.slice(0, LONG).replace(/\s+\S*$/, '') + '…' : m.body
  return (
    <article className={'zt-inbox-item zt-k-' + m.kind + (m.read ? '' : ' unread')}>
      <div className="zt-inbox-ico"><KindIcon kind={m.kind} /></div>
      <div className="zt-inbox-main">
        <div className="zt-inbox-meta">
          <span>{KIND_LABEL[m.kind] || 'Message'}{!m.read && <i className="zt-inbox-new">New</i>}</span>
          <time dateTime={new Date(m.createdAt).toISOString()} title={new Date(m.createdAt).toLocaleString('en-GB')}>{inboxWhen(m.createdAt)}</time>
        </div>
        <h4>{m.title}</h4>
        {body && <p>{body}</p>}
        <div className="zt-inbox-actions">
          {long && <button type="button" className="zt-inbox-more" onClick={() => setOpen((o) => !o)}>{open ? 'Show less' : 'Show more'}</button>}
          {m.link && LINK_LABEL[m.link] && <button type="button" className="zt-inbox-link" onClick={() => onGo(m)}>{LINK_LABEL[m.link]}</button>}
          {/* [b531] bifat ca citit + sters, pe fiecare mesaj (cerut de operator) */}
          <span className="zt-inbox-own">
            {!m.read && (
              <button type="button" className="zt-inbox-tick" aria-label={'Mark “' + m.title + '” as read'} title="Mark as read" onClick={() => onRead(m.id)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" /></svg>
                <span>Read</span>
              </button>
            )}
            <button type="button" className="zt-inbox-del" aria-label={'Delete message “' + m.title + '”'} title="Delete" onClick={() => onDelete(m.id)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>
            </button>
          </span>
        </div>
      </div>
    </article>
  )
}

export function InboxModal({ visible, onClose }: Props) {
  const items = useInboxStore((s) => s.items)
  const unread = useInboxStore((s) => s.unread)
  const loaded = useInboxStore((s) => s.loaded)
  const load = useInboxStore((s) => s.load)
  const markAllRead = useInboxStore((s) => s.markAllRead)
  const markRead = useInboxStore((s) => s.markRead)
  const remove = useInboxStore((s) => s.remove)
  const openModal = useUiStore((s) => s.openModal)
  const [filter, setFilter] = useState<Filter>('all')

  // La deschidere aduce lista. [b531] Necititele raman necitite pana le bifezi (sau „Mark all read") —
  // inainte se marcau toate citite la inchidere, iar bifa n-ar fi avut rost.
  useEffect(() => { if (visible) void load() }, [visible, load])

  function close() { onClose() }

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length }
    for (const m of items) c[m.kind] = (c[m.kind] || 0) + 1
    return c
  }, [items])
  const shown = filter === 'all' ? items : items.filter((m) => m.kind === filter)

  function go(m: InboxItem) {
    if (!m.link) return
    void markRead(m.id)
    if (m.link === 'journal') { window.open('/journal.html', '_blank', 'noopener'); return }
    onClose()
    openModal(m.link as never)
  }

  return (
    <ModalOverlay id="minbox" visible={visible} onClose={close} maxWidth="560px">
      <header className="zt-inbox-head">
        <div className="zt-inbox-titles">
          <h3>Messages</h3>
          <span>Product updates, notices, account and support</span>
        </div>
        <div className="zt-inbox-tools">
          <span className={'zt-inbox-count' + (unread ? ' on' : '')}>{unread ? unread + ' unread' : 'Up to date'}</span>
          <button type="button" className="zt-inbox-close" aria-label="Close messages" onClick={close}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      </header>
      <div className="zt-inbox-bar">
        <div className="zt-inbox-seg" role="tablist" aria-label="Filter messages">
          {FILTERS.filter((f) => f.id === 'all' || counts[f.id]).map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)}>
              {f.label}{f.id !== 'all' && counts[f.id] ? <em>{counts[f.id]}</em> : null}
            </button>
          ))}
        </div>
        <div className="zt-inbox-bulk">
          <button type="button" className="zt-inbox-markall" disabled={!unread} onClick={() => { void markAllRead() }}>Mark all read</button>
          <button type="button" className="zt-inbox-markall zt-inbox-delread" disabled={!items.some((m) => m.read)} onClick={() => { void remove('read') }}>Delete read</button>
        </div>
      </div>
      <div className="mbody act zt-inbox" style={{ display: 'block' }}>
        {!loaded && <div className="zt-inbox-empty">Loading messages…</div>}
        {loaded && shown.length === 0 && <div className="zt-inbox-empty">No messages here yet. Product updates, notices and replies from support will appear in this inbox.</div>}
        {shown.map((m) => <Item key={m.id} m={m} onGo={go} onRead={(id) => { void markRead(id) }} onDelete={(id) => { void remove([id]) }} />)}
        {loaded && shown.length > 0 && unread === 0 && <div className="zt-inbox-foot">You're all caught up</div>}
      </div>
    </ModalOverlay>
  )
}
