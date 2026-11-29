<!-- generat din docs/BOOK_OF_ALL.md linia 15666 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🙈🔕 2026-11-29 — b448: adminul scos din aplicatia principala; Telegram fara zgomot

**Cerut de operator:** „scoatem e mai bine... daca cineva sparge contul sa nu vada" + „la telegram am multe mesaje spam... lasa doar alea bune".
**Admin:** iconita de admin si castile de suport (care la admin deschideau panoul) apar doar pe `admin.zeus-terminal.com`. `/auth/me` trimite doar `adminPanelHere` (da/nu), nu adresa. Casuta de suport (`/api/support/inbox|thread/:id|reply`) raspunde 404 pe domeniul principal; firul propriu al utilizatorului neschimbat.
**Scapare gasita in b432 (a mea):** poarta de admin tinea cont de litere mari/mici, Express nu: `/auth/ADMIN/...` trecea pe domeniul principal (cerea in continuare sesiune de admin). Reparat + test.
**Telegram:** scoase cele 4 mesaje „Pending" (masurat pe 28 nov, contul 1: 280 create, 108 umplute + 1 momentum, 166 expirate); „Started" doar la admin, „Stopped" scos. **Nou:** cerere de cont (email mascat, max 5/ora) si mesaj de suport (fara text, max 1/10 min pe utilizator). Raman: intrari, iesiri, add-on, AT pornit/oprit, erori, halt, securitate.
**Ramas, de hotarat:** alte rute de admin care raspund inca pe domeniul principal (doctor, ring5, BYOI admin, rapoarte de paritate, cateva din `server.js`/`trading.js`); mesajele de suport sosite live pe WebSocket ajung si la o sesiune de admin de pe domeniul principal.
Test: `tests/unit/b448-admin-telegram.test.js`. Tag `pre-b448`.
