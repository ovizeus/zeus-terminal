// [2026-11-30] b467 — monedele alese pentru AUTOTRADE nu se pastrau: la pornire grila bifa TOATE si
// punea alegerea pe „toate" (null) fara sa citeasca ce era salvat; urmatoarea salvare a setarilor
// trimitea apoi null pe server, peste alegerea omului. Aici e regula, pura si testata.

/** Alegerea salvata, filtrata la monedele care exista acum. null = toate. */
export function savedAtSymbols(configured: string[], saved: unknown): string[] | null {
  if (!Array.isArray(saved)) return null
  const keep = saved.filter((s): s is string => typeof s === 'string' && configured.includes(s))
  if (keep.length === 0 || keep.length === configured.length) return null
  return keep
}

/** Ce trimite pushTCtoServer. [b468] Doar tabul/dispozitivul in care omul a BIFAT efectiv grila trimite
 *  lista. Altfel un al doilea client deschis (PC, alt tab) primea actualizarea setarilor si retrimitea
 *  copia lui veche („toate") peste alegere, la ~40 s dupa SAVE. Fara bifare aici: cheia lipseste si
 *  serverul pastreaza ce are. */
export function atSymbolsForPush(selected: string[] | null | undefined, touchedHere = false): string[] | null | undefined {
  if (!touchedHere || selected === undefined) return undefined
  return selected || null
}
