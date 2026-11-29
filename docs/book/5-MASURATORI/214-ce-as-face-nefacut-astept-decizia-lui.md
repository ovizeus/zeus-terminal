<!-- generat din docs/BOOK_OF_ALL.md linia 12141 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Ce aş face (NEFĂCUT — aştept decizia lui)

1. **Scrie o linie per TRANZIŢIE a întrerupătorului, nu per poll refuzat.** Întrerupătorul ştie când se deschide şi când se închide; pollerele n-au de ce să povestească fiecare acelaşi lucru.
2. **La închidere, un rezumat:** „circuitul `binance:klines` a stat deschis 42s, a refuzat 118 interogări". Un rând în loc de o mie, şi mai informativ.
3. **Trimite 503-urile sintetizate în telemetrie**, ca tabloul de bord să nu mai mintă.

Estimare: mic şi izolat — atinge `binanceGateway` şi `circuitBreaker`, nu calea banilor.

---
