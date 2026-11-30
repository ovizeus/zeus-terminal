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

/** Ce trimite pushTCtoServer: nimic (cheie lipsa) cat timp alegerea nu a fost inca citita. */
export function atSymbolsForPush(selected: string[] | null | undefined): string[] | null | undefined {
  if (selected === undefined) return undefined
  return selected || null
}
