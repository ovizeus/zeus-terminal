<!-- generat din docs/BOOK_OF_ALL.md linia 14310 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Reparaţia

Garda sare **doar** peste istoric (`seedHistory = false`), restul funcţiei rulează. Test: `tests/unit/bootGuardKeepsLiveFeed.test.js` — rulează `subscribe` întreg, în ban şi fără; 2 mutanţi omorâţi (inclusiv `return`-ul vechi pus la loc). Testul vechi verifica doar funcţia pură `shouldSeedAtBoot`; nimeni nu verifica ce face `subscribe` după ce garda spune „nu".

Suită completă: 10.687 trecute, EXIT=0.
