import { useCallback, useState } from 'react'
import { useATStore } from '../../stores'
import { api } from '../../services/api'
import { appConfirm } from '../common/confirmDialog'
import { toast } from '../../data/marketDataHelpers'

// [b495] Oprirea PE CONT (pusa de verificatorul de drift) se vede acum in bara de mod: o eticheta rosie
// „ENTRIES PAUSED", cu motivul in cuvinte si butonul „Resume entries". Serverul ridica oprirea doar daca
// bursa si Zeus se potrivesc ACUM (POST /api/at/halt/resume); altfel spune ce nu se potriveste.

type Diff = { exchangeOnly?: Array<{ symbol: string; side: string }>; dbOnly?: Array<{ symbol: string; side: string }>; sizeMismatch?: Array<{ symbol: string; side: string }> }
type ResumeResult = { ok: boolean; reason?: string; wasActive?: boolean; diff?: Diff; state?: { accountHalt?: { active: boolean; reason?: string | null; ts?: number | null } } }


/** Motivul opririi, in cuvinte. */
export function describeHaltReason(reason: string | null | undefined): string {
  const r = String(reason || '')
  const m = r.match(/^DRIFT_DETECTED:(\{.*\})$/)
  if (m) {
    try {
      const c = JSON.parse(m[1]) as { exchangeOnly?: number; dbOnly?: number; sizeMismatch?: number }
      const parts: string[] = []
      if (c.dbOnly) parts.push(`${c.dbOnly} only in Zeus`)
      if (c.exchangeOnly) parts.push(`${c.exchangeOnly} only on the exchange`)
      if (c.sizeMismatch) parts.push(`${c.sizeMismatch} with a different size`)
      return `Your positions in Zeus and on the exchange don't match (${parts.join(', ') || 'details in the log'}). New entries are paused on your account only; exits keep working.`
    } catch { /* cade mai jos */ }
  }
  if (r.startsWith('DRIFT')) return "Your positions in Zeus and on the exchange don't match. New entries are paused on your account only; exits keep working."
  return `New entries are paused on your account by a safety check${r ? ` (${r})` : ''}. Exits keep working.`
}

/** Raspunsul serverului la „Resume entries", in cuvinte. */
export function describeResumeResult(r: ResumeResult): string {
  if (r.ok) return r.wasActive === false ? 'Entries are not paused.' : 'Entries resumed. Your positions match the exchange.'
  if (r.reason === 'drift' && r.diff) {
    const items = [
      ...(r.diff.dbOnly || []).map((p) => `${p.symbol} ${p.side} only in Zeus`),
      ...(r.diff.exchangeOnly || []).map((p) => `${p.symbol} ${p.side} only on the exchange`),
      ...(r.diff.sizeMismatch || []).map((p) => `${p.symbol} ${p.side} different size`),
    ]
    return `Still not matching: ${items.join('; ') || 'see the log'}. Fix it, then try again.`
  }
  if (r.reason === 'no_signal') return 'The exchange did not answer. Try again in a minute.'
  if (r.reason === 'not_drift') return 'This pause was not set by the position check, so it cannot be lifted here.'
  if (r.reason === 'too_soon') return 'Please wait a few seconds before trying again.'
  return 'Could not resume entries. Try again in a minute.'
}

export function AccountHaltChip() {
  const halt = useATStore((s) => (s as any).accountHalt as { active: boolean; reason?: string | null } | null)
  const [busy, setBusy] = useState(false)

  const onTap = useCallback(async () => {
    if (busy || !halt) return
    const { confirmed } = await appConfirm({
      title: 'Entries paused on your account',
      tone: 'info',
      body: describeHaltReason(halt.reason) + '\n\nZeus will check the exchange now. If everything matches, entries resume.',
      confirmLabel: 'RESUME ENTRIES',
      cancelLabel: 'KEEP PAUSED',
    })
    if (!confirmed) return
    setBusy(true)
    try {
      const r = (await api.post('/api/at/halt/resume', undefined)) as unknown as ResumeResult
      if (r && r.state && r.state.accountHalt) useATStore.setState({ accountHalt: r.state.accountHalt } as any)
      toast(describeResumeResult(r || { ok: false }), 5000)
    } catch {
      toast('Could not resume entries. Try again in a minute.', 5000)
    } finally {
      setBusy(false)
    }
  }, [busy, halt])

  if (!halt || !halt.active) return null
  return (
    <button type="button" className="zmb-halt-chip" onClick={onTap} disabled={busy}
      title={describeHaltReason(halt.reason)} aria-label="Entries paused on your account — tap for details">
      ⏸ ENTRIES PAUSED
    </button>
  )
}
