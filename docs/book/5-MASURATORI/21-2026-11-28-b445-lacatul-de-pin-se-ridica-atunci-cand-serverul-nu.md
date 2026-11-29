<!-- generat din docs/BOOK_OF_ALL.md linia 15580 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🔐 2026-11-28 — b445: lacatul de PIN se ridica atunci cand serverul nu raspundea

**Gasit pe drum** in jurnalul nginx: `/auth/pin/status` refuzat de `limit_req zone=zeus_auth` (10/min, rafala 5, pe tot `/auth/`) — 19 refuzuri intr-o zi, pe cererile operatorului.
**Bug:** `_pinIsSet()` raspundea `false` la orice refuz sau lipsa de retea → `_pinCheckLock` **ridica lacatul** si stergea semnul `zeus_pin_hint`.
**Reparat:** `_pinIsSet()` da `null` cand nu stie; lacatul ramane (sau se pune daca dispozitivul stie de PIN), semnul ramane, reintrebare la 8/15/30/60 s. `BiometricToggle` si `SecurityNudgeModal` nu mai trateaza necunoscutul ca „fara PIN".
Test: `client/src/core/__tests__/pinStatusUnknown.test.ts` (7; 5 picau inainte). Client 2.459 verzi, typecheck curat.
**RAMAS, cu acordul operatorului:** limita nginx numara si citirile (GET) din aplicatie; propunere: 10/min doar pe POST (login, PIN, parola), limita separata mai larga pe GET.
Tag pre-b445 / post-b445.
