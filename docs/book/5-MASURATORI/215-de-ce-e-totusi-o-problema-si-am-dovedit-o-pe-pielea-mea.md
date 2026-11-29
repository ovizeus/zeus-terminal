<!-- generat din docs/BOOK_OF_ALL.md linia 12133 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## De ce e totuşi o problemă — şi am dovedit-o pe pielea mea

**1. Nu ajung niciodată în telemetrie.** `binanceGateway` sintetizează 503-ul **înainte de fetch**, deci răspunsul nu trece prin învelişul de telemetrie şi `errors5xx` rămâne **0**. b275 (19 oct) a reparat *textul din log* să spună motivul, dar **orbirea telemetriei a rămas.** Tabloul de bord spune „sănătos" în timp ce mii de interogări sunt refuzate.

**2. Logul nu poate deosebi o pâlpâire de o cădere.** Amândouă arată ca mii de linii identice.

**3. Îngroapă semnalele reale.** Am demonstrat-o chiar eu, azi: **toată sesiunea ţi-am raportat „zero erori"**, fiindcă am căutat `error` în log, iar astea sunt `WARN`. Erau 19.000 de linii pe care nu le-am văzut niciodată.
