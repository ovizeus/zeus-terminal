<!-- generat din docs/BOOK_OF_ALL.md linia 15679 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## ✉️📊 2026-11-29 — b450: confirmare prin email la inscriere; ICHNOS pe 16 monede

**Cerut de operator.**
**Confirmare:** la inscriere contul ramane `email_confirmed=0` (migrarea 439; conturile vechi = 1), pleaca un link (24 h, o singura folosire, in baza doar amprenta, cheia in `#` ca sa nu ajunga in jurnale). Confirmarea se face la apasarea butonului pe `confirm-email.html` (scanerele de email nu confirma). Abia atunci: „am primit cererea" catre om + Telegram/email catre admin. Intrare neconfirmata → mesaj + link nou (max 3/ora). Inscriere repetata → acelasi raspuns, parola nu se schimba. Admin: insigna EMAIL NOT CONFIRMED, nu se numara in asteptare. Fara SMTP: ca inainte.
**ICHNOS:** +XRP, DOGE, ADA, ZEC, LINK, AVAX, SUI, LTC, ATOM, NEAR, BCH, UNI (socket Bybit separat, doar footprint — nu atinge fluxul de tranzactionare; datele se aduna de la pornire). Alta moneda: mesaj in mijloc cu lista monedelor.
Teste `b450-email-confirm.test.js`, `footprintAlts.test.js`. Tag `pre-b450`.
