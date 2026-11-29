<!-- generat din docs/BOOK_OF_ALL.md linia 14587 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🔐 2026-11-13/14 — ACCES BETA „view-only" pentru conturile noi — CONSTRUIT (b382)

Urmează planul de mai sus. Răspunsurile operatorului: şterge complet uid=11; conturile existente rămân cu acces complet; cele noi primesc doar chart, indicatori, date de piaţă şi lichidări; BYOI tot sub lacăt; pictogramele rămân la vedere, cu mesaj.

### Ce face
- **Nivel pe cont:** `users.access_level` = `viewer` | `full` (migrarea `426_user_access_level`). Coloana porneşte `viewer`; conturile aprobate şi adminii au fost ridicaţi la `full` o singură dată, în migrare. Adminul e mereu `full`.
- **Poarta (server):** `server/middleware/viewerGate.js`, montată imediat după `sessionAuth`. Listă EXACTĂ de 41 de rute (metodă + cale) permise unui viewer; orice altă rută de sub `/api` → `403 { error: 'beta_locked', feature, message }`. Nu pe prefix: o rută nouă sub `/api/market` nu devine vizibilă din greşeală.
- **Motoarele:** un viewer nu intră în bucla brain-ului (`serverBrain.updateConfig`, `_restoreStcFromDb`, şi ciclul îl scoate dacă a fost coborât între timp) şi nu primeşte nicio intrare (`serverAT.processBrainDecision`). Ieşirile şi protecţiile poziţiilor existente nu sunt atinse.
- **Cade închis:** nivel lipsă, valoare necunoscută, cont inexistent sau eroare la citire = `viewer`.
- **Aplicaţia:** `client/src/core/betaGate.ts`. Pictogramele de activitate (AutoTrade, Manual Trade, DSL, DSL Drive, OMEGA, MultiExchange, ARES, THEIA, Post-Mortem, PnL Lab, Activity) şi ferestrele BYOI / jurnal rămân la vedere cu lacăt; apăsate, arată fereastra „… is locked during beta". Eticheta „BETA · view-only access" în antet. Schimbarea modului (demo/live) e şi ea oprită.
- **Admin → Users:** eticheta FULL / VIEW-ONLY pe fiecare cont şi butoanele „Grant full" (cu confirmare) / „Set view-only". Ruta `POST /auth/admin/access-level`, doar admin, cu rând `ADMIN_ACCESS_LEVEL` în audit. Aprobarea unui cont nou îl lasă view-only.
- **Maneta de urgenţă:** `VIEWER_GATE_ENABLED=false` în mediu → toţi sunt `full`, ca înainte.

### Ce poate chema un viewer (cele 41 de rute)
Chart şi piaţă (`/api/market/*` pe nume, `/api/sd/symbols`, `/api/fng`), lichidări (`liq-panel`, `liq-map`, `liq-predict`, `bookmap`, `/api/liq/recent`), indicatori (`/api/indicators/*`, citirea `/api/byoi/config` şi `/api/byoi/indicators`), contul lui (`/api/profile`, `/api/sync/state`, `/api/sync/user-context`, `/api/user/settings`), suport, referral, versiunea aplicaţiei. Singurele scrieri permise sunt pe contul propriu (8 rute), fixate într-un test.

### Greşeli prinse înainte de livrare
1. **Cursă la pornire.** Garda de `fetch` din aplicaţie tăia cererile cât timp nivelul era „viewer implicit", adică şi unui cont FULL, la fiecare reîncărcare, până răspundea `/auth/me`. „Nu ştim încă" nu e „viewer": acum garda şi lacătele acţionează doar după ce serverul a confirmat nivelul (`accessKnown`).
2. **Test care nu apăra nimic.** Testul pentru garda de intrare verifica „întoarce null"; proba prin mutaţie a trecut cu garda scoasă, fiindcă decizia era respinsă şi de alte porţi. Acum verifică rândul de jurnal al porţii, pentru viewer da şi pentru full nu.
3. **10 teste de bani picate la prima rulare** (`oppositeSideGuard`, `r1-block-chokepoint`): îşi făceau conturile de probă prin `INSERT` brut, deci view-only. Contractul lor nu s-a schimbat; pregătirea lor declară acum explicit un cont cu acces complet.

### Ştergerea contului de probă
`scripts/purge-user.js --id 11 --email mihutovidiu27@yahoo.com [--apply]`: cere id ŞI email ale aceluiaşi rând, refuză adminii, fără `--apply` doar numără, totul într-o tranzacţie, verifică la sfârşit că nimic nu mai poartă id-ul. Repetat pe o copie a backup-ului din 13 nov: 384.361 de rânduri din 28 de tabele, 17 secunde, `quick_check` ok, ceilalţi 8 utilizatori neatinşi. Pe baza vie erau 512.699 de rânduri în 27 de tabele şi zero poziţii deschise (numărat 13 nov).

### Limite cunoscute
- Lacătele din aplicaţie acoperă dock-ul, ferestrele şi comutatorul de mod. Secţiunile vechi din pagina principală care cheamă rute de activitate nu au toate lacăt vizibil; pentru ele, citirile tac, iar orice scriere arată mesajul de beta. De văzut pe telefon cu contul de probă.
- `/api/srv-pos` e montat înaintea autentificării (diagnostic, existent dinainte), deci nu trece prin poartă.
- Nerandat în browser.

**Teste noi:** server `viewerGate` (25, cu inventarul rutelor reale şi locul montării), `betaGateEngines` (9), `admin-access-level` (8), `purgeUser` (5); client `betaGate` (20), `betaDock` (4). Plasa de întoarcere: tag `pre-viewer-gate`.

### ✅ 2026-11-13 18:38 UTC — b382 PORNIT: acces BETA view-only viu, contul de probă scos

**Teste înainte de livrare:** server 10.734 trecute pe 4 sferturi (EXIT=0 pe toate), client 2.079, typecheck curat.

**Livrarea (o singură repornire, 17 secunde de oprire):** `pm2 stop` → `wal_checkpoint(TRUNCATE)` → copie a bazei cu serverul oprit (`data/db_backups/zeus-pre-purge-20261113.db`, 3,9 G) → `purge-user.js --id 11 --apply` (518.506 rânduri din 27 de tabele + rândul din `users`; „Rows still carrying id 11: 0") → `pm2 start`. Înainte: zero poziţii deschise pe toate conturile; banul activ era doar pe testnet.

**Măsurat după pornire:**
- migrarea `426_user_access_level` aplicată; uid 1, 2, 5, 12, 13, 14, 15 = `full`; uid 19 şi 20 (neaprobate) = `viewer`;
- `[ALT_WS_FEEDS=ON]` pe toate cele 7 simboluri;
- `brain_decisions` în 4 minute: uid 1, 5, 12–15 ≈ 42 fiecare, uid 2 (Bybit) porneşte cu câteva zeci de secunde mai târziu, ca de obicei;
- nicio eroare nouă în afară de cele două refuzuri locale de testnet de la pornire (aşteptate);
- uid 11: zero rânduri în `users`, `brain_decisions`, `at_state`.

**Neverificat pe viu:** un viewer adevărat lovind o rută blocată (nu fabric sesiuni). Asta e proba operatorului: îşi reface contul, îl aprobă, vede lacătele.

**Două lucruri care NU au mers cum trebuia:**
1. **Build de client servit înaintea serverului.** La 18:18 UTC lucrarea a fost comisă, unită în `main`, urcată şi construită (`public/app`) în timp ce serverul era încă pe b381. Aplicaţia nouă citea nivelul din `/auth/me`, serverul vechi nu-l trimitea, deci conturile `full` care NU sunt admin (uid 2, 5, 12–15) ar fi văzut lacăte ~20 de minute, până la repornirea de la 18:38. Motoarele lor de pe server nu au fost atinse. Regula care trebuia respectată: când clientul depinde de un câmp nou al serverului, serverul porneşte ÎNTÂI.
2. **Acele comenzi de la 18:18 nu apar în firul meu de lucru.** Mesajul „continuă" a sosit de două ori; cel mai probabil a rulat şi o a doua tură în paralel, care a făcut commit-ul, merge-ul, build-ul şi a început un backup rămas neterminat (`zeus-pre-viewer-gate-20261114.db`, şters). Conţinutul commit-ului e exact lucrarea mea, verificat. De ţinut minte: înainte de orice pas ireversibil, verific starea reală (ramură, `reflog`, `pm2`), nu ce cred că am lăsat.

**Backup online blocat:** `sqlite3 .backup` pe baza vie nu a terminat în 20 de minute (baza se scrie continuu). Copia făcută cu serverul oprit a durat 7 secunde. Pentru o copie sigură înaintea unei scrieri mari: oprit, apoi `cp`.

**Rămâne operatorului:** îşi reface contul `mihutovidiu27@yahoo.com`, îl aprobă din Admin (rămâne VIEW-ONLY), verifică pe telefon; apoi hotărăşte conturile 19 (Brazilia) şi 20 (China). Întoarcere dacă e nevoie: `VIEWER_GATE_ENABLED=false`, sau tag-ul `pre-viewer-gate`.

### 🔐 2026-11-13 — Lacăt vizibil pe BYOI şi EXP (doar client)

Cerut de operator în timp ce îşi refăcea contul de probă: „să pui lacăt şi pe BYOI". Fereastra BYOI era deja închisă pentru un cont view-only (apăsarea arăta mesajul de beta), dar butonul de pe chart nu avea niciun semn. Acum butoanele `BYOI` şi `EXP` din rândul de unelte al chartului şi rândul „Build your own" din lista de indicatori poartă un lacăt mic galben când contul e view-only. Pentru conturile cu acces complet nu se schimbă nimic.

Fişiere: `ChartControls.tsx`, `betagate.css`. Client 2.079 teste, typecheck curat, build după teste. Serverul neatins, fără repornire.
