// ════════════════════════════════════════════════════════════════════════════
// [b519] Banda DSL (PL / ODSL / PR / IV): etichetele se aseaza pe RANDURI ca sa nu se calce,
// si se tin in interiorul cardului la margini. DOAR asezare — liniile, culorile si logica DSL
// raman neatinse. Cardul se regenereaza la fiecare tick (innerHTML), deci se ruleaza dupa fiecare randare.
// Fara masuratori (ascuns / jsdom) etichetele raman centrate pe linia lor, ca inainte.
// ════════════════════════════════════════════════════════════════════════════
export const LANE = 28 // inaltimea unui rand de eticheta (doua linii: nume + pret)
const GAP = 6
const BAR_FALLBACK = 30

export type Side = 'top' | 'bot'
export interface LabelIn { x: number; w: number; side: Side }
export interface LabelOut { left: number; lane: number }

/** Pur: x = centrul liniei (px), w = latimea etichetei; intoarce pozitia stanga si randul. */
export function layoutLabels(items: LabelIn[], width: number, gap = GAP): { items: LabelOut[]; lanes: { top: number; bot: number } } {
  const out: LabelOut[] = items.map(() => ({ left: 0, lane: 0 }))
  const lanes = { top: 0, bot: 0 }
  for (const side of ['top', 'bot'] as Side[]) {
    const idx = items.map((_, i) => i).filter((i) => items[i].side === side).sort((a, b) => items[a].x - items[b].x)
    const ends: number[] = []
    for (const i of idx) {
      const { x, w } = items[i]
      const left = Math.max(0, Math.min(width - w, x - w / 2))
      let lane = ends.findIndex((e) => left >= e + gap)
      if (lane < 0) { lane = ends.length; ends.push(0) }
      ends[lane] = left + w
      out[i] = { left: Math.round(left), lane }
    }
    lanes[side] = ends.length
  }
  return { items: out, lanes }
}

/** Pe DOM: fiecare `[data-dsl-lvl]` cu etichete `[data-lbl][data-x=%][data-side=top|bot]`. */
export function layoutDslLevelLabels(root: ParentNode | null | undefined): void {
  if (!root) return
  root.querySelectorAll<HTMLElement>('[data-dsl-lvl]').forEach((wrap) => {
    const width = wrap.clientWidth
    if (!width) return
    const els = Array.from(wrap.querySelectorAll<HTMLElement>('[data-lbl]'))
    if (!els.length) return
    const bar = wrap.querySelector<HTMLElement>('.dsl-lvl-bar')
    const barH = (bar && bar.offsetHeight) || BAR_FALLBACK
    const items: LabelIn[] = els.map((el) => ({
      x: (Math.max(0, Math.min(100, Number(el.dataset.x) || 0)) / 100) * width,
      w: el.offsetWidth || 0,
      side: el.dataset.side === 'bot' ? 'bot' : 'top',
    }))
    const r = layoutLabels(items, width)
    const T = r.lanes.top * LANE, B = r.lanes.bot * LANE
    wrap.style.paddingTop = T + 'px'
    wrap.style.paddingBottom = B + 'px'
    els.forEach((el, i) => {
      const { left, lane } = r.items[i]
      el.style.left = left + 'px'
      el.style.transform = 'none'
      el.style.top = (items[i].side === 'top' ? T - (lane + 1) * LANE : T + barH + 3 + lane * LANE) + 'px'
    })
  })
}
