<!-- generat din docs/BOOK_OF_ALL.md linia 15610 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🧊 2026-11-28 — DE REPARAT: curatarea `brain_decisions` ingheata serverul 47–114 s

Alarma „BRAIN DEAD / GLOBAL HALT ARMED" de la 22:12 UTC (inainte de repornire). Azi, fiecare tacere mare de dupa 07:00 se termina cu linia `[G-5] brain_decisions prune` (de 11 ori).
**Cauza probabila (plan de interogare):** `bdPruneNoTrade` foloseste `idx_bd_linked (linked_seq IS NULL)` = parcurge aproape toata tabela cand ramane sub un lot; celelalte trei niveluri au `+linked_seq` si folosesc `idx_bd_action`, acesta nu. Neconfirmat inca prin cronometrare.
**Efect:** cat dureaza inghetarea nu ruleaza nimic, nici DSL/SL. Reparatia (posibil index nou pe o baza de 9 GB) asteapta acordul operatorului.
