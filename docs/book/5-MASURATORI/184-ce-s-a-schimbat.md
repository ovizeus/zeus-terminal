<!-- generat din docs/BOOK_OF_ALL.md linia 14112 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Ce s-a schimbat

- `server/services/bookFeed.js` — reţine ultimul refuz (`deepRefusal: {reason, at}`), cu expirare la 180 s (`refusalIfFresh`), ca un refuz vechi să nu rămână lipit pe panou.
- `server/routes/market.js` — trimite `stall` **numai** când harta e goală.
- `client/src/bookmap/book.ts` — `bookStallMessage()`: text propriu pe `suppressed_banned`, `warm_class_b`/`rate_limit`, `circuit_open`, `network`, `http_*`; altfel textul de pornire.
- `client/src/components/dock/LiqMapPanel.tsx` — afişează motivul.
