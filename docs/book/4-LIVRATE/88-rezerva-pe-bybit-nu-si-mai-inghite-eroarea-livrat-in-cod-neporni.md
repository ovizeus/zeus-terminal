<!-- generat din docs/BOOK_OF_ALL.md linia 14267 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Rezerva pe Bybit nu-şi mai înghite eroarea (livrat în cod, NEpornit)

- `bybitRest.fetchKlines` — fiecare `null` îşi lasă motivul (`lastKlineFailure()`): `unsupported_interval`, `network`, motivul porţii (`circuit_open`…), `http_NNN`, `retCode_N`, `bad_shape`, `empty`. Un succes îl şterge.
- `routes/marketProxy.js` — `fallbackEdge()`: o linie WARN la cădere (cu motiv), una INFO la revenire. Nu la fiecare cerere.
- `tests/unit/bybitKlineFallbackReason.test.js` — 11 teste, 3 mutanţi omorâţi.
