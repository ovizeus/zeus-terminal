<!-- generat din docs/BOOK_OF_ALL.md linia 15675 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 📧 2026-11-29 — b449: email catre admin la o cerere noua de cont

**Cerut de operator.** La inscriere in asteptare pleaca, pe langa Telegram, un email la adresa contului de admin: adresa solicitantului, ora UTC, tara (antetul Cloudflare `CF-IPCountry`), IP, dispozitiv (aplicatia Android + model). Acelasi plafon de 5/ora; IP/tara/dispozitiv curatate; fara adresa panoului in email; cu codul anti-phishing. Test `b449-admin-request-email.test.js`. Tag `pre-b449`. Suita server 11.296 verzi.
