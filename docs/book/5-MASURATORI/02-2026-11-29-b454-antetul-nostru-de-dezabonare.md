<!-- generat din docs/BOOK_OF_ALL.md linia 15702 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## ✉️ 2026-11-29 — b454: antetul nostru de dezabonare

Cerut de operator („da pune al nostru"). Brevo punea „Dezabonare" pe emailuri; apasarea putea bloca si codurile de login. `mailHeaders()` → `List-Unsubscribe: <…/support.html>` pe toate cele 3 cai (fara one-click). **Neconfirmat** daca Brevo il pastreaza: proba trimisa 13:27 UTC, operatorul verifica antetele (NU apasa butonul). Test `mail-unsubscribe-header.test.js`.

**b454 confirmat pe viu** (antetele din Tuta): DKIM/DMARC/SPF pass, `List-Unsubscribe` e al nostru; Brevo adauga `List-Unsubscribe-Post: One-Click`, dar POST pe support.html nu face nimic. Ramas in Brevo: stersul cheilor nefolosite + expeditorul vechi, apoi blocarea pe IP.
