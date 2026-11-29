<!-- generat din docs/BOOK_OF_ALL.md linia 14949 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 👣 2026-11-16 (9) — ICHNOS „Connection lost" la pornire; furtuna de cereri gasita

Operatorul: la prima deschidere ICHNOS „face figuri" si isi revine la refresh. Masurat in nginx: 8 raspunsuri **429** la footprint, 17:14. Limita globala e 600 cereri/min pe utilizator (`middleware/rateLimit.js`), iar in acel minut telefonul lui a trimis **734** de cereri, 124 refuzate: `/api/dsldrive/state` 139, `/api/omega/mood` 120 (2/s), `/api/omega/health` 62, `/api/market/funding` 51, `/api/market/markprice` 47, `/api/omega/voice` 39, `/api/dsldrive/scoreboard` 39 — ICHNOS doar 13. Un singur dispozitiv; dupa 17:20 nu mai apare, deci o rafala (probabil cat era deschis OMEGA / DSL Drive). **Furtuna e un bug separat, nereparat** — de investigat (bucle de reimprospatare dublate).

ICHNOS: un 429 golea panoul si scria eroarea pana la refresh. Acum un refuz de moment (429, 5xx, retea) pastreaza datele, asteapta `Retry-After` (sau 15 s), cererea are timeout de 8 s, iar reimprospatarea e la 5 s in loc de 3. Test cu timp simulat in `ichnosPanel.test.ts`.
