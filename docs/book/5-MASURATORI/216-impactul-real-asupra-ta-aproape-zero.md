<!-- generat din docs/BOOK_OF_ALL.md linia 12127 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Impactul real asupra ta: aproape zero

`BASE_BACKOFF_MS = 1000`, iar valorile măsurate în log sunt 1006–1033ms — adică **backoff-ul stă la bază, nu escaladează**. Sondă de reîncercare după 30s. Deci o pauză de ordinul **unei secunde** pe eveniment. Chartul nu simte.

Şi acum, în clipa asta: telemetria arată **462 de apeluri alt-klines, 462 reuşite, 0 erori**, iar logul viu are **0** avertismente. Funcţionează perfect.
