<!-- generat din docs/BOOK_OF_ALL.md linia 15573 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🔏 2026-11-28 — Authenticated Origin Pulls PORNIT (pasul 1 din lista cu operatorul)

Operatorul a aprins comutatorul **Global** in Cloudflare → SSL/TLS → Origin Server (poza), apoi `sudo scripts/origin-pulls.sh enable`.
**Dovada pe trafic real:** 90 de raspunsuri bune (88×200, 2×304 pe HTTP/2), 0 erori de certificat; conectare directa fara certificat → **400**.
Configuratia vie e copiata in `scripts/nginx/zeus-terminal.site.conf`. **Revenire:** `sudo scripts/origin-pulls.sh disable`. Nu se stinge comutatorul din Cloudflare cat timp nginx cere certificatul (site-ul ar cadea): intai `disable`, apoi comutatorul.
Limita: certificatul global dovedeste „vine de la Cloudflare", nu „din contul nostru Cloudflare".
