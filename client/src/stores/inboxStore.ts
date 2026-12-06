// [2026-12-04] b471 — căsuța de mesaje (plicul din antet). Mesajele stau pe server, pe cont.
import { create } from 'zustand'

export type InboxKind = 'update' | 'announcement' | 'account' | 'support'
export interface InboxItem {
  id: number
  kind: InboxKind
  title: string
  body: string
  link: string
  createdAt: number
  read: boolean
  global: boolean
}

interface InboxStore {
  items: InboxItem[]
  unread: number
  loaded: boolean
  load: () => Promise<void>
  markAllRead: () => Promise<void>
  /** [b531] bifeaza un mesaj ca citit */
  markRead: (id: number) => Promise<void>
  /** [b531] sterge mesaje doar pentru contul tau: o lista de id-uri sau 'read' (toate cele citite) */
  remove: (what: number[] | 'read') => Promise<void>
}

const HDR = { 'Content-Type': 'application/json', 'X-Zeus-Request': '1' }

export const useInboxStore = create<InboxStore>((set, get) => ({
  items: [],
  unread: 0,
  loaded: false,
  load: async () => {
    try {
      const r = await fetch('/api/inbox', { credentials: 'include' })
      if (!r.ok) return
      const j = await r.json()
      if (j && j.ok) set({ items: Array.isArray(j.items) ? j.items : [], unread: Number(j.unread) || 0, loaded: true })
    } catch (_) { /* fara retea: ramane ce era */ }
  },
  markAllRead: async () => {
    if (get().unread === 0) return
    // optimist: bulina dispare imediat, serverul confirma
    set((s) => ({ unread: 0, items: s.items.map((m) => ({ ...m, read: true })) }))
    try {
      const r = await fetch('/api/inbox/read', { method: 'POST', credentials: 'include', headers: HDR, body: JSON.stringify({ all: true }) })
      const j = await r.json().catch(() => null)
      if (j && j.ok && typeof j.unread === 'number') set({ unread: j.unread })
    } catch (_) { /* la urmatoarea incarcare se reface */ }
  },
  markRead: async (id) => {
    const m = get().items.find((x) => x.id === id)
    if (!m || m.read) return
    set((s) => ({ unread: Math.max(0, s.unread - 1), items: s.items.map((x) => (x.id === id ? { ...x, read: true } : x)) }))
    try {
      const r = await fetch('/api/inbox/read', { method: 'POST', credentials: 'include', headers: HDR, body: JSON.stringify({ ids: [id] }) })
      const j = await r.json().catch(() => null)
      if (j && j.ok && typeof j.unread === 'number') set({ unread: j.unread })
    } catch (_) { /* */ }
  },
  remove: async (what) => {
    // optimist: dispare imediat din lista; serverul confirma numarul de necitite
    set((s) => {
      const gone = (x: InboxItem) => (what === 'read' ? x.read : what.includes(x.id))
      const lostUnread = s.items.filter((x) => gone(x) && !x.read).length
      return { items: s.items.filter((x) => !gone(x)), unread: Math.max(0, s.unread - lostUnread) }
    })
    try {
      const body = what === 'read' ? { read: true } : { ids: what }
      const r = await fetch('/api/inbox/delete', { method: 'POST', credentials: 'include', headers: HDR, body: JSON.stringify(body) })
      const j = await r.json().catch(() => null)
      if (j && j.ok && typeof j.unread === 'number') set({ unread: j.unread })
    } catch (_) { /* */ }
  },
}))

/** Textul bulinei: 1..9, apoi 9+. */
export function inboxBadge(n: number): string {
  return n > 9 ? '9+' : String(n)
}

/** Data relativă scurtă, în engleză (UI în engleză). */
export function inboxWhen(ts: number, now = Date.now()): string {
  const d = Math.max(0, now - Number(ts || 0))
  const m = Math.floor(d / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return m + ' min ago'
  const h = Math.floor(m / 60)
  if (h < 24) return h + ' h ago'
  const days = Math.floor(h / 24)
  if (days < 7) return days === 1 ? 'yesterday' : days + ' days ago'
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
