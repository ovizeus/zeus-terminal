<!-- generat din docs/BOOK_OF_ALL.md linia 14139 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Martorul

`server/services/banWitness.js` (nou, pur, nu aruncă) + cablat în `binanceSigner._setIpBan`: la fiecare trecere în SUPPRESSED scrie în `binance_rate_state_log` sursele de top după greutate, ritmul pe 1/5 minute, presiunea şi sursa cu cele mai multe 4xx. O linie per ban, în bază — supravieţuieşte rotirii logurilor. **Intră în vigoare la următorul reload.**
