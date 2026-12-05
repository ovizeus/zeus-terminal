// [b502] Tragerea in jos pentru refresh, ca la Bybit (cerut de operator):
//  - porneste de ORIUNDE pe ecran cand pagina e sus de tot (inainte: doar din primii 120 px = headerul);
//  - in loc de „ZEUS REFRESHING" apare stema Zeus, care creste si se roteste cu degetul si se
//    invarte cat se reincarca.
// Pazele care raman: un deget, pagina sus de tot, fara derulare in ultimele 500 ms, nu in zone care
// deruleaza singure (chart, campuri, ferestre). `button` NU mai blocheaza: aproape tot ecranul e butoane.

export const PTR_BLOCK_SEL = 'input,textarea,select,[contenteditable],.chart-section,#mc,.modal,.mover,.at-log,.journal-wrap,.ob-live,.znc-log'
export const PTR_SCROLL_COOLDOWN = 500

export function ptrStartAllowed(g: { fingers: number; clientY: number; scrollTop: number; msSinceScroll: number; insideScrollable: boolean }): boolean {
  if (g.fingers !== 1) return false
  if (g.scrollTop > 0) return false
  if (g.msSinceScroll < PTR_SCROLL_COOLDOWN) return false
  if (g.insideScrollable) return false
  return true
}

/** Cum arata stema la un progres de tragere (0 = abia incepe, 1 = prag atins). */
export function ptrVisual(progress: number): { rotate: number; scale: number; opacity: number } {
  const p = Math.max(0, Math.min(1, Number(progress) || 0))
  return {
    rotate: Math.round(p * 360),
    scale: Math.round((0.55 + 0.45 * p) * 1000) / 1000,
    opacity: Math.round((0.35 + 0.65 * p) * 1000) / 1000,
  }
}

// [b503] Dupa o tragere (pornita chiar si de pe un buton / o bulina), atingerea care vine imediat
// dupa NU trebuie sa actioneze butonul: o bulina ALGO din TOP 300 muta chartul pe ALGO.
export const PTR_CLICK_GUARD_MS = 450
export function ptrSwallowClick(lastPullEndTs: number, now: number): boolean {
  return lastPullEndTs > 0 && now - lastPullEndTs >= 0 && now - lastPullEndTs <= PTR_CLICK_GUARD_MS
}
