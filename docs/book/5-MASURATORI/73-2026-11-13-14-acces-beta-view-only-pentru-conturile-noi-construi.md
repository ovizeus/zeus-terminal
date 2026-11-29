<!-- generat din docs/BOOK_OF_ALL.md linia 14556 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🔐 2026-11-13/14 — ACCES BETA „view-only" pentru conturile noi — CONSTRUIT (b382)

Urmează planul din secţiunea de mai sus. Operatorul a confirmat: uid=11 se şterge complet; conturile existente rămân cu acces complet; cele noi pornesc view-only; BYOI tot cu lacăt; pictogramele rămân la vedere şi la apăsare apare mesajul de beta.

### Ce are voie un cont view-only (lista exactă, 41 de rute)
Chart şi date de piaţă (`/api/market/*` — klines, ticker, depth, funding, OI, sentiment, top), lichidări (`liq-panel`, `liq-map`, `liq-predict`, `bookmap`, `/api/liq/recent`), indicatori (`/api/indicators/*`, citirea `/api/byoi/config` şi `/api/byoi/indicators`), contul lui (`/api/profile`, `/api/sync/state`, `/api/sync/user-context`, `/api/user/settings`), suport (`send`, `thread`, `unread`), `/api/referral`, şi rutele aplicaţiei (`version`, `app/version`, `client-error`, `ws/health`).

### Ce e refuzat (403 `beta_locked`, cu numele funcţiei)
Autotrade (`/api/at/*`, `/api/tc/*`, `/api/panic`), tranzacţii (`order`, `positions`, `balance`, `leverage`, `manual`, `addon`, `openOrders`, `risk`, `/api/exchange/*`), ARES, DSL şi DSL Drive, brain, OMEGA şi Ring5, jurnal şi rapoarte (`journal`, `performance`, `session-review`, `compare`, `missed-trades`, `regime-history`, `exposure`, `dashboard`), alerte Telegram, clasament şi profilurile altora, cererile BYOI. Orice rută nouă e refuzată până e pusă pe listă.

### Cum e făcut
- **`server/services/accessLevel.js`** — `levelOfUser` (pură), `levelOf`/`isViewer` cu memorie de 10 s, golită la schimbare. Cade închis: fără un `'full'` exact în `users.access_level`, contul e viewer; adminul e mereu full. `VIEWER_GATE_ENABLED=false` stinge poarta.
- **`server/middleware/viewerGate.js`** — lista exactă (metodă + cale, nu prefix) şi middleware-ul, montat în `server.js` imediat după `sessionAuth`.
- **Baza:** migrarea `426_user_access_level` adaugă coloana cu `'viewer'` implicit şi ridică o singură dată la `'full'` conturile deja aprobate şi adminii. `db.setAccessLevel`.
- **Motoarele:** `serverBrain.updateConfig`, `_restoreStcFromDb` şi ciclul principal sar/scot un viewer; `serverAT.processBrainDecision` refuză intrarea (un rând de jurnal pe cont). Ieşirile unei poziţii existente nu trec prin poartă.
- **Auth:** `/auth/me` trimite `accessLevel`; `POST /auth/admin/access-level` (doar admin, cu rând în `audit_log`: `ADMIN_ACCESS_LEVEL`).
- **Aplicaţia:** `client/src/core/betaGate.ts` (lacăte, mesaj, garda de `fetch`), `BetaNotice`/`BetaBadge`, lacăt pe pictogramele din dock, pe ferestre (`uiStore.openModal`), pe comutatorul de mod; în Admin → Users: eticheta FULL / VIEW-ONLY şi butoanele „Grant full" / „Set view-only". Aprobarea lasă contul view-only.
- **`scripts/purge-user.js`** — ştergerea completă a unui cont (fără `--apply` doar numără; cere id ŞI email; refuză adminul; o singură tranzacţie).

### Greşeli prinse pe drum (toate înainte de build)
1. **Cursă la pornire.** Garda de `fetch` şi lacătele tratau „nu ştim încă nivelul" ca „viewer". Până răspundea `/auth/me`, un cont FULL ar fi pierdut primele cereri şi ar fi văzut lacăte la fiecare reîncărcare. Acum nimic nu se închide până când serverul CONFIRMĂ view-only (`accessKnown`).
2. **Test care nu apăra nimic.** „`processBrainDecision` întoarce null pentru viewer" trecea şi cu garda scoasă (decizia de test era respinsă de alte porţi). Proba prin mutaţie l-a prins; acum verifică rândul de jurnal al porţii, pentru viewer şi nu pentru full.
3. **10 teste de pe drumul banilor au picat** (`oppositeSideGuard`, `r1-block-chokepoint`): îşi făceau conturi de probă fără acces complet, deci poarta le refuza intrarea înainte de garda testată. Contractul lor nu s-a schimbat; pregătirea creează acum un cont full. La prima corectură am stricat ghilimelele într-unul şi suita nu mai pornea — reparat.
4. **Fişiere sursă deţinute de root** (19, din 8 nov) în `client/src`, `tests`, `docs` — date înapoi lui `zeus`.

### Limite cunoscute, spuse dinainte
- Lacătele din aplicaţie nu au fost văzute într-un browser. Poarta de pe server nu depinde de ele, dar aşezarea şi orice buton rămas fără lacăt se văd abia la proba operatorului cu contul lui refăcut.
- Pe pagina principală pot exista zone de trading în afara dock-ului care nu au lacăt vizual. Apăsate, serverul refuză, iar garda de `fetch` arată mesajul de beta la orice scriere refuzată.
- Aplicaţia unui viewer încă cere în buclă câteva citiri din zonele închise; garda le opreşte local, fără reţea.
- `/api/srv-pos` e montat deasupra autentificării (diagnostic vechi, dinainte de lucrarea asta) şi nu trece prin poartă.
