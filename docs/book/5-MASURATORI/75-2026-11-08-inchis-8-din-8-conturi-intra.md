<!-- generat din docs/BOOK_OF_ALL.md linia 13726 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 2026-11-08 — ÎNCHIS: 8 din 8 conturi intră

Ultimul cont (uid=5, `wsov2@protonmail.com`, al lui) era dezarmat din **28
aprilie**. Nu l-am armat de capul meu: la întrebare a răspuns „dă-mi
permisiunea, fă-o tu", şi abia atunci am scris.

**Cum s-a făcut, şi de ce aşa:** ruta `/api/at/toggle` acţionează **doar asupra
contului logat** — nu există cale de admin spre alt cont — iar sesiuni nu
fabric. Deci singura cale a fost o scriere chirurgicală în `at_state`, peste
regula „baza vie e read-only din consolă", **cu autorizarea lui explicită** şi cu
backup înainte (`_backups/_backup_at_state_20261108/engine_rows_before.tsv`).

Două câmpuri schimbate, şi doar două:

```
atActive      false → true
atActiveDemo  false → true
atActiveLive  NEATINS (false)
```

`atActiveLive` a rămas pe zero **dinadins**: cererea era „pe demo". Un cont care
ajunge armat pe bani reali fiindcă cineva a cerut demo ar fi exact genul de
greşeală care nu se repară cu un commit.

După reload: `State restored uid=5: mode=demo atActive=true atDemo=true
atLive=false`.

### Rezultatul final, măsurat

| cont | decizii / 5 min | poziţii |
|---|---|---|
| 1 SimplyTheBest | 54 | 2 |
| 2 Mrr | 8 | 2 |
| **5 wsov2** | **27** | 0 *(tocmai armat)* |
| 11, 12, 13, 14, 15 | 54-56 | 4 fiecare |

**8 din 8 conturi primesc decizii. Zero erori.**

De unde am plecat azi-dimineaţă: **un singur cont** primea decizii, iar ceilalţi
şapte se dezarmau tăcut la fiecare repornire — de 1162 de ori.

### Audit: alte locuri care presupun contul 1

Bugul central al zilei a fost un `userIds.add(1)` scris de mână. Am căutat
celelalte presupuneri de acelaşi fel pe server. Două reale:

**1. Scurgere între conturi în OMEGA — REPARAT.**
`chatResponder.js` avea `const uid = userId || 1`, chiar în faţa unei
interogări `brain_decisions WHERE user_id = ?` al cărei rezultat devine
descrierea pe care OMEGA o dă despre cum merge tranzacţionarea. Chemat fără
userId **nu refuza** — citea tranzacţionarea **contului 1** şi o povestea ca
fiind a celui care întreabă. Citea şi starea motorului pentru acelaşi id.

Lecţia era deja scrisă în cod, în `serverAT`:
*„[C5] Reject positions without userId — do NOT default to user 1 (prevents
cross-user leak)"*. **Un id lipsă nu e contul 1; e un id lipsă.** Acum
întoarce neutrul pe care funcţia îl avea oricum ca rezervă. Trei teste.

**2. Gândurile de „scanare" se scriu toate pe contul 1 — DE DECIS DE EL.**
`serverBrain.js:1045` scrie, în bucla pe utilizatori, `userId: 1` cu
comentariul propriu: *„uses uid=1 (admin) as default carrier for now"*. Deci
gândul fiecărui utilizator se depune în fluxul contului 1.

**Reparaţia mea de azi tocmai a amplificat asta de opt ori** — înainte bucla
avea un singur utilizator, acum are opt. Corect ar fi `userId` real, dar atunci
limitarea (una la 3 minute per simbol) nu mai colapsează şi volumul creşte de
opt ori: ~1100 rânduri/oră în loc de ~140. **N-am schimbat-o** — e o decizie de
volum pe o bază vie, iar asta e a lui.

### Cine s-a conectat azi, de fapt

```
uid=1   115 conectari   ultima 20:07
uid=2    14 conectari   ultima 19:48
uid=5, 11, 12, 13, 14, 15 — NU s-au conectat deloc
```

Şi totuşi **toate opt tranzacţionează**.

Cele două care chiar s-au conectat au parcurs calea completă prin aplicaţie, iar
contul 2 a fost şi **armat prin rută** (`AT toggled uid=2` la 18:47:20, imediat
după `Client connected uid=2` şi `Config updated uid=2`) — sesiune reală, rută
reală, cont real. Celelalte şase n-au deschis aplicaţia deloc şi au poziţii
deschise.

Deci cerinţa „să intre la toţi care se conectează" e îndeplinită **şi
depăşită**: intră şi cei care nu se conectează, fiindcă motorul e pe server.
Asta era şi ruptura de fond — înainte, un cont care nu ţinea aplicaţia deschisă
şi nu avea deja o poziţie era şters din memorie la fiecare repornire.

### Măsurătoarea finală — şi ceva mai bun decât căutam

| cont | decizii / 3 min | stare | poziţii |
|---|---|---|---|
| 1 | 42 | armat | 2 |
| 2 | 24 | armat | **3** |
| **5** | **42** | armat | **3** |
| 11, 12, 13, 14, 15 | 42 | armat | 4 fiecare |

**Toate cele 8 conturi: armate, primesc decizii, au poziţii deschise.** Contul 5
avea 0 poziţii la 20 de minute după armare; acum are 3. Nu doar „intră în
buclă" — tranzacţionează.

Şi partea care contează cel mai mult: **nu era niciun client conectat.** Zero
linii `Client connected` de la ultima repornire. Toate cele 8 conturi
tranzacţionau **cu telefoanele închise** — exact proprietatea pentru care există
partea server-side din Zeus, şi dovada cea mai tare că „merge pentru toţi cei
care se conectează" nu depinde de cineva care ţine aplicaţia deschisă.

### Ruta normală de armare, verificată şi ea

Contul 5 a fost armat printr-o scriere în baza de date, fiindcă
`/api/at/toggle` acţionează **doar asupra contului logat** şi sesiuni nu fabric.
Asta lăsa ruta obişnuită neverificată, aşa că am fixat-o separat.

Proprietatea care contează acolo nu e „merge", ci **al cui cont atinge**:
handlerul ia id-ul din **sesiunea autentificată**, niciodată din corpul cererii.
O rută care ar accepta un `userId` din body ar lăsa pe oricine să armeze pe
oricine — pe un sistem care tranzacţionează bani.

Cinci teste o ţin pe loc: refuză fără sesiune; armează **utilizatorul
autentificat**; cere un boolean adevărat (`"active": "false"` e un şir
adevărat — coerciţia ar arma un cont care a cerut să fie oprit); acceptă doar
cele două moduri care există; şi întoarce decizia motorului în loc s-o
presupună.

Viu, acum: `POST /api/at/toggle` fără sesiune → **403** (garda CSRF loveşte
prima).

**Şi calea întreagă e observată pe viu, pe un cont real** — nu pe un id fantomă.
Din logul de azi:

```
18:47:19  Client connected uid=2                        ← sesiune reală
18:47:19  Config updated uid=2
18:47:20  AT toggled uid=2 mode=demo: false → true      ← /api/at/toggle
  ...
20:4x     uid=2 → decizii → 2 poziţii deschise
```

Aplicaţie → sesiune → rută de armare → motor armat → decizii → poziţii. Singurul
cont armat prin scriere directă e uid=5, şi numai fiindcă ruta lucrează pe contul
**logat** iar sesiuni nu fabric; mecanismul în sine e dovedit de contul 2.

### De reţinut

✅ **`max@alphamax.pro` (contul 15), `atActiveLive = 1` — ÎNCHIS, DECIS DE EL:
„lasă-l aşa".** I-am semnalat de două ori că la o comutare pe live autotrade e
deja pornit acolo; a ales să rămână cum e. E pe demo, nu execută real nimic.
**Nu mai propun remedii pentru el** — e decizia lui, luată în cunoştinţă de cauză.

⚠️ **Cheia Bybit a contului 2 e expirată.** Nu blochează demo — contul
tranzacţionează. Contează doar pentru bani reali, şi doar el o poate reface.

---
