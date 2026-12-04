/**
 * Zeus Terminal — Storage helpers (ported from public/js/data/storage.js)
 * Trade journal, localStorage, funding rate countdown, OI delta tracking
 *
 * NOTE: reads/writes old JS globals (TP, S, el, fP, escHtml, _ZI, toast, Intervals, oiHistory, etc.)
 * via window.* — these are still managed by bridge-loaded old JS.
 */

import { getSymbol, getFRCountdown, getOI } from './stateAccessors'
import { oiHistory, TP } from '../core/state'
import { el } from '../utils/dom'
import { toast } from '../data/marketDataHelpers'
import { _ZI } from '../constants/icons'
import { recordDailyClose } from '../engine/dailyPnl'
import { usePositionsStore } from '../stores/positionsStore'
import { useUiStore } from '../stores/uiStore'
const w = window as Record<string, any> // kept for w.Intervals, w.ZLOG, oiHistory, w.ZT_capArr

export function _safeLocalStorageSet(key: string, data: unknown): boolean {
  try {
    const str = typeof data === 'string' ? data : JSON.stringify(data)
    if (str.length > 900000) { console.warn('[ZEUS] localStorage cap hit for key:', key, str.length, 'bytes'); return false }
    localStorage.setItem(key, str)
    return true
  } catch (e: any) { console.warn('[ZEUS] localStorage write failed:', key, e.message); return false }
}

export function addTradeToJournal(trade: Record<string, any>): void {
  TP.journal.unshift(trade)
  if (TP.journal.length > 200) TP.journal.length = 200
  renderTradeJournal()
  // [AUDIT-20260619 P3] persist the full in-memory cap (200), not 50 — a cold
  // reload before the server-journal merge otherwise restores only 50 entries.
  _safeLocalStorageSet('zt_journal', TP.journal.slice(0, 200))
  if (trade.journalEvent === 'CLOSE' && typeof recordDailyClose === 'function') recordDailyClose(trade)
  // Sync closed trades to server SQLite (Full Journal reads from there)
  if (trade.journalEvent === 'CLOSE') {
    _reportTradeToServer(trade)
  }
}

/** POST closed trade to server so Full Journal (at_closed table) has all trades */
function _reportTradeToServer(trade: Record<string, any>): void {
  // [Phase 12.A — Batch G] Stamp exchange + env snapshot from uiStore so the
  // server persists truth-at-close for client-reported trades. Null fallback
  // when store has no truth yet — never fake "Binance".
  const _u = (() => { try { return useUiStore.getState() } catch (_) { return null } })()
  const _exch = _u ? _u.activeExchange : null
  const _env = _u ? _u.executionEnv : null
  const _payload = Object.assign({}, trade, {
    exchange: (trade.exchange === 'binance' || trade.exchange === 'bybit' || trade.exchange === 'gate') ? trade.exchange : (_exch || null),
    env: (trade.env === 'DEMO' || trade.env === 'TESTNET' || trade.env === 'REAL') ? trade.env : (_env || null),
  })
  fetch('/api/journal/report', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Zeus-Request': '1' },
    body: JSON.stringify(_payload),
  }).catch(() => { /* silent — localStorage is fallback */ })
}

// [R9] Journal render = store patch. React <JournalRow> owns rendering
// from `positionsStore.journal`; this function simply republishes TP.journal
// so the reactive list stays in sync after addTradeToJournal / loadJournalFromStorage.
export function renderTradeJournal(): void {
  try {
    usePositionsStore.getState().setJournal((TP.journal || []).slice())
  } catch (_) { /* ignore */ }
}

export function loadJournalFromStorage(): void {
  try {
    const raw = localStorage.getItem('zt_journal')
    if (raw) { TP.journal = JSON.parse(raw); renderTradeJournal() }
  } catch (e: any) {
    console.warn('[loadJournalFromStorage] Parse failed:', e.message)
    if (typeof w.ZLOG !== 'undefined') w.ZLOG.push('ERROR', '[loadJournalFromStorage] ' + e.message)
    TP.journal = []
  }
}

export function exportJournalCSV(): void {
  if (!TP.journal.length) { toast('No trades to export'); return }
  const hdr = 'Time,Side,Symbol,Entry,Exit,PnL,Leverage,Reason\n'
  function csvSafe(v: unknown): string { const s = String(v || ''); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s }
  const rows = TP.journal.map((t: any) =>
    `${csvSafe(t.time)},${csvSafe(t.side)},${csvSafe(t.sym || getSymbol().replace('USDT', ''))},${t.entry || 0},${t.exit || 0},${(Number(t.pnl) || 0).toFixed(2)},${csvSafe(t.lev || '—')},${csvSafe(t.reason || 'Manual')}`
  ).join('\n')
  const blob = new Blob([hdr + rows], { type: 'text/csv' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
  a.download = `zeus_journal_${new Date().toISOString().slice(0, 10)}.csv`
  a.click(); toast('Journal exported!', 3000, _ZI?.ok)
}

export function startFRCountdown(): void {
  w.Intervals.set('frCountdown', () => {
    const frCd = getFRCountdown(); if (!frCd) return
    const now = Date.now(); const rem = frCd - now
    if (rem <= 0) { const cd = el('frCd'); if (cd) cd.style.display = 'none'; return }
    const mm = Math.floor(rem / 60000); const ss = Math.floor((rem % 60000) / 1000)
    const str = (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss
    const cd = el('frCd')
    if (cd) { cd.textContent = str; cd.style.display = 'inline'; cd.className = 'fr-cd' + (rem < 300000 ? ' warn' : '') }
    const dtfrc = el('dtfrc'); if (dtfrc) dtfrc.textContent = str
  }, 1000)
}

export function trackOIDelta(): void {
  const oi = getOI().oi
  if (!oi) return
  const now = Date.now()
  // [FLOW-ALIGN 2026-10-19] Pretul intra odata cu OI-ul, in ACEEASI inregistrare.
  // AION compara variatia de open interest cu variatia de pret; fara pretul de
  // la momentul citirii ar fi comparat OI pe 30 de mostre cu pretul de pe ultimul
  // tick — doua ferestre de timp diferite, deci un regim raportat gresit.
  oiHistory.push({ oi: oi, ts: now, price: (w.S && w.S.price) || null })
  if (typeof w.ZT_capArr === 'function') w.ZT_capArr(oiHistory, 2000)
  while (oiHistory.length > 0 && oiHistory[0].ts < now - 1200000) oiHistory.shift()
  const t5 = now - 300000
  const old5 = oiHistory.find((h: any) => h.ts >= t5)
  const delta5 = el('oiDelta5m')
  if (delta5 && old5 && oi) {
    const pct = ((oi - old5.oi) / old5.oi * 100)
    if (Math.abs(pct) > 0.01) {
      delta5.style.display = 'inline'
      delta5.textContent = (pct > 0 ? '▲' : pct < 0 ? '▼' : '') + (pct > 0 ? '+' : '') + pct.toFixed(2) + '%'
      delta5.className = 'oi-delta ' + (pct > 0 ? 'up' : 'dn')
    } else delta5.style.display = 'none'
  }
}
