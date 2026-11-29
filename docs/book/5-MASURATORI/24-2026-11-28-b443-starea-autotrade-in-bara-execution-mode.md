<!-- generat din docs/BOOK_OF_ALL.md linia 15555 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🟢 2026-11-28 — b443: Starea AutoTrade in bara EXECUTION MODE

**Cerut de operator (captura):** punctul mov din bara DEMO MODE sa devina VERDE cand AT are pozitii deschise, cu „autotrade on" mic langa, si ROSU cand nu are, cu starea AT scrisa; la fel pe DEMO, TESTNET si REAL.

**Facut** (client): `components/layout/modeBarAt.ts` — `atBarState` (pura) + `useAtBarState` (citeste `TP.demoPositions` / `TP.livePositions` dupa modul motorului, ca dock-ul; la `zeus:positionsChanged`, `zeus:atStateChanged` si la 3 s). Texte: `AUTOTRADE ON · N OPEN` (verde), `AUTOTRADE ON · NO POSITIONS`, `AUTOTRADE OFF`, `AUTOTRADE KILL SWITCH` (rosu). Pozitiile AT ramase deschise dupa oprirea AT tot dau verde (sunt AT si sunt deschise). `ModeBar.tsx`: atribut `data-at` pe `#zmbIndicator` + randul mic `.zmb-at-state`. **Culoarea e pe atribut, nu pe clasa**, pentru ca `ui/modebar.ts::updateModeBar` (calea veche) rescrie `className` la punct. CSS in `app.css` cu selector cu ID (bate `.zmb-ind-*` din `main.css`, care se incarca dupa).

**Teste:** 6 noi (`modeBarAt.test.ts`, picau inainte), client 2452 verzi, typecheck curat. Neverificat vizual: Chrome headless nu porneste ca root pe VPS — de vazut pe telefon. Tag pre-b443 / post-b443.
