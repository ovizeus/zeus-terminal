<!-- generat din docs/BOOK_OF_ALL.md linia 15648 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🧊✅ 2026-11-29 — b446: inghetarea de la curatarea `brain_decisions` REPARATA

**Cauza confirmata prin cronometrare** (citire, proces separat): `SELECT ... final_tier='NO_TRADE' AND linked_seq IS NULL AND ts<?` cand nu mai era un lot plin = **48.575 ms** (scana prin `idx_bd_linked`). Curatarea ruleaza la **3 minute dupa fiecare pornire** si apoi la 24 h → tacerile de 46–90 s si alarma „BRAIN DEAD". (Nota de pe 28 „de 11 ori pe zi" venea din numarul mare de reporniri, nu dintr-o rulare deasa.)
**Reparat:** index partial `idx_bd_notrade_ts ON brain_decisions(ts) WHERE final_tier='NO_TRADE' AND linked_seq IS NULL` + `INDEXED BY` (fallback la interogarea veche daca indexul lipseste), migrarea `438`. Regula de stergere neschimbata.
**Pe viu:** Zeus oprit ~1 min, index construit in 56 s; interogarea 1 ms / 0 ms. 25 pozitii deschise, toate demo; backup local + Drive din aceeasi noapte.
**Teste:** `brain-prune-no-trade-index.test.js` (3; 2 picau inainte), server 11.276 verzi. Revenire: `DROP INDEX idx_bd_notrade_ts` + tag `pre-b446-prune`.
**Ramas mic:** `mlAuditPrune` sterge intr-o singura instructiune (~2 s de scanare).
**Confirmat pe viu** (04:03:17 UTC): curatarea a sters 2.905 NO_TRADE + 736 blocked; cea mai lunga tacere din jurnal de la pornire 11 s (inainte 46–90 s), fara GLOBAL HALT.
