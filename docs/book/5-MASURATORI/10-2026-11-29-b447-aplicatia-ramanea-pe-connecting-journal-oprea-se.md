<!-- generat din docs/BOOK_OF_ALL.md linia 15657 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🔌✅ 2026-11-29 — b447: aplicatia ramanea pe CONNECTING (Journal oprea serverul ~28 s)

**Raportat** cu poza de pe telefon. **Masurat:** cererea locala catre server nu raspundea in 10 s; din 11:17:51 serverul statea in reprize de 27–29 s, cat timp aplicatia era deschisa.
**Cauza** (cronometrata, citire in proces separat): metadatele de intrare din `GET /api/journal` (`user_id=? AND linked_seq IN (...) ORDER BY ts`) mergeau pe `idx_bd_user_ts` = toate deciziile contului: **27.275 ms**. Pe `idx_bd_linked`: **13 ms**. better-sqlite3 e sincron, deci totul sta.
**Vechime:** din b391 (20 nov); in jurnale apare si pe 24–28 nov (pana la 41 s). Nu vine de la b446.
**Reparat:** `database.bdMetaBySeqs` cu `INDEXED BY idx_bd_linked`, folosit de `routes/journal.js`. Test `journal-entry-meta-index.test.js` (3; picau inainte). Tag `pre-b447-journal`.
**Greseala mea in timpul lucrului:** oprind o suita de teste pornita prea devreme, `kill` a ajuns la PID 1 (procesul parinte era deja orfan). Pentru systemd, SIGTERM = re-executare (11:22:02); serviciile au ramas active, Zeus nerepornit. **Regula:** inainte de `kill` pe un PPID verifica sa nu fie 1.
**Confirmat pe viu** (11:25 UTC): aplicatia s-a reconectat, `/api/journal` 200 fara intrari `[SLOW]`. Suita server: 11.278 verzi, 3 sarite, 1 picat = test cu tragere la sorti `mlDslBanditEpoch` (~1 din 18 rulari), nelegat; reparat (200 -> 2000 trageri, commit 839d3a40).
