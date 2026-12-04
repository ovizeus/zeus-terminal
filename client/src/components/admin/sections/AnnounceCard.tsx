// [2026-12-04] b473 — trimite un mesaj în plicul utilizatorilor (toți sau un cont), din Admin → Support / Ops.
import { useState } from 'react'

const HDR = { 'Content-Type': 'application/json', 'X-Zeus-Request': '1' }

export function AnnounceCard() {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [to, setTo] = useState<'all' | 'one'>('all')
  const [email, setEmail] = useState('')
  const [kind, setKind] = useState<'announcement' | 'update'>('announcement')
  const [link, setLink] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const ready = title.trim().length > 0 && title.length <= 120 && body.length <= 2000 && (to === 'all' || /.+@.+\..+/.test(email.trim()))

  async function send() {
    if (!ready || busy) return
    if (to === 'all' && !confirm) { setConfirm(true); return }
    setBusy(true); setMsg(null)
    try {
      const r = await fetch('/api/inbox/broadcast', {
        method: 'POST', credentials: 'include', headers: HDR,
        body: JSON.stringify({ title: title.trim(), body: body.trim(), kind, link, ...(to === 'one' ? { email: email.trim() } : {}) }),
      })
      const j = await r.json().catch(() => null)
      if (r.ok && j && j.ok) {
        setMsg({ ok: true, text: to === 'all' ? 'Sent to every account.' : 'Sent to ' + email.trim() + '.' })
        setTitle(''); setBody(''); setConfirm(false)
      } else {
        setMsg({ ok: false, text: (j && j.error) || 'Not sent (' + r.status + ').' })
      }
    } catch (_) { setMsg({ ok: false, text: 'Not sent: no connection.' }) }
    setBusy(false)
  }

  return (
    <section className="zt-announce" aria-labelledby="zt-announce-h">
      <div className="zt-announce-head">
        <h4 id="zt-announce-h">Send a message</h4>
        <span>Appears in the users' inbox (envelope icon in the header).</span>
      </div>
      <div className="zt-announce-row">
        <label htmlFor="ann-to">To</label>
        <select id="ann-to" value={to} onChange={(e) => { setTo(e.target.value as 'all' | 'one'); setConfirm(false) }}>
          <option value="all">All accounts</option>
          <option value="one">One account (email)</option>
        </select>
        <select id="ann-kind" aria-label="Message type" value={kind} onChange={(e) => setKind(e.target.value as 'announcement' | 'update')}>
          <option value="announcement">Notice</option>
          <option value="update">Product update</option>
        </select>
      </div>
      {to === 'one' && <input id="ann-email" type="email" placeholder="user@email.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />}
      <input id="ann-title" type="text" placeholder="Title (max 120)" maxLength={120} value={title} onChange={(e) => { setTitle(e.target.value); setConfirm(false) }} />
      <textarea id="ann-body" rows={4} placeholder="Message (max 2000)" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="zt-announce-row">
        <label htmlFor="ann-link">Button</label>
        <select id="ann-link" value={link} onChange={(e) => setLink(e.target.value)}>
          <option value="">None</option>
          <option value="journal">Open journal</option>
          <option value="news">Open market news</option>
          <option value="markets">Open global markets</option>
          <option value="settings">Open settings</option>
          <option value="support">Open support</option>
        </select>
        <button type="button" className={'zt-announce-send' + (confirm ? ' confirm' : '')} disabled={!ready || busy} onClick={send}>
          {busy ? 'Sending…' : confirm ? 'Confirm: send to everyone' : 'Send'}
        </button>
      </div>
      {msg && <div className={'zt-announce-msg ' + (msg.ok ? 'ok' : 'err')} role="status">{msg.text}</div>}
    </section>
  )
}
