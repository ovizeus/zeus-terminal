<!-- generat din docs/BOOK_OF_ALL.md linia 13552 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 2026-11-08 — REPARAT: intră acum toţi utilizatorii, nu doar contul 1

Cererea: *„repara tot sa mearga bine sa intre la toti care se conecteaza"*.
Backup în `_backups/_backup_multiuser_at_20261108`.

### Reparaţia 1 — starea nu se mai pierde la repornire ✅ LIVE

Mulţimea de utilizatori restauraţi la pornire se construia din **poziţii
deschise** plus uid=1 scris cu mâna. Acum se construieşte din **starea
salvată**, iar poziţiile deschise şi uid=1 se adaugă peste.

**Dovada, din logul viu de după repornire:**

```
State restored uid=1  …  atDemo=true
State restored uid=2  …  atDemo=true      ← prima dată vreodată
State restored uid=5  …  atDemo=false     ← chiar e oprit, corect
State restored uid=11,12,13,14,15 …
```

Înainte: **o singură linie, uid=1**. Acum: **toţi 8**.

### Reparaţia 2 — feedul fiecărei burse porneşte din conturi ✅ LIVE

Feedurile porneau doar când cineva **schimba** bursa în timpul vieţii
procesului. Acum, la pornire, se citesc conturile active şi se porneşte feedul
pentru fiecare bursă pe care chiar e cineva.

```
primed feeds from active accounts: binance, bybit
BYBIT_FEED  connected to wss://stream.bybit.com/v5/public/linear
BYBIT_FEED  subscribe ack OK: 10 topics
```

### Reparaţia 3 — garda împotriva tăcerii ✅ LIVE

Un cont armat care nu primeşte decizii peste 15 minute **spune asta o dată**, şi
spune şi când îşi revine. Declanşat pe **tranziţie**, nu pe tick — lecţia de la
potopul `circuit_open` rămâne: un adevăr repetat la fiecare ciclu e un adevăr pe
care nimeni nu-l citeşte.

### REZULTATUL, măsurat pe viu

**Înainte: 1 cont primea decizii. Acum: 6** (1, 11, 12, 13, 14, 15). uid=5 nu e
în listă fiindcă e **chiar** dezarmat în starea lui salvată — adică exact ce
trebuie.

### Reparaţia 4 — istoricul bybit ⏳ SCRISĂ ŞI TESTATĂ, AŞTEAPTĂ UN RELOAD

Contul 2 tot nu intră, şi am găsit de ce: un simbol e „gata" la **50 de bare**.
Feedul binance îşi aduce istoricul prin REST când se abonează; cel de bybit
**nu o făcea deloc** — doar fluxul live. Deci un simbol bybit avea nevoie de
**~4 ore** de lumânări de 5m ca să devină utilizabil, pe un server care
reporneşte mult mai des. Practic: niciodată.

Am adăugat aducerea istoricului prin REST, emiţând **aceleaşi** evenimente ca
fluxul live, cele mai vechi întâi, ca să nu existe cale specială în consumator.

**Prima versiune a ieşit cu `history seeded: 0 bars`** — şi motivul e
instructiv: planificatorul răspunde apelurilor de date de la pornire cu un
**503 sintetic** (`reason=warm_class_b`), ca să apere bugetul de greutate al
Binance. Puteam să ocolesc poarta; n-am făcut-o — **există dintr-un motiv**.
Am pus în schimb **reîncercare cu răgaz crescător** (20s, 45s, 90s, 180s), care
aşteaptă să treacă încălzirea.

### Verificări

Server **10.588** teste, 4 shard-uri, fiecare **exit 0**. **+28 teste noi**.
Mutaţii omorâte: întoarcerea la „doar poziţii deschise", feedurile care nu mai
pornesc, avertismentul care se repetă la fiecare ciclu.

### ✅ TOT LIVE — şi contul 2 chiar a intrat

După ce a aprobat reload-ul, reparaţia 4 a intrat şi ea. Dar nu din prima:

**`history seeded: 0 bars over 12 symbol/timeframe pairs`.** Douăsprezece perechi
primiseră date, şi nicio bară nu ieşise. Cauza: cablarea mea chema `_emit(...)`,
**o funcţie care nu există în modulul ăla** — se foloseşte `_emitter.emit`. Apelul
arunca la fiecare bară, iar `try/catch`-ul meu defensiv, pus ca „un ascultător
prost să nu oprească tot", a **înghiţit eroarea de 2400 de ori în tăcere**. Logul
suna ca o piaţă goală, nu ca o greşeală de scriere.

Am reparat apelul şi am făcut tăcerea imposibilă: dacă vin date şi nu iese nicio
bară, se scrie **ERROR**, cu primul mesaj de eroare păstrat. Trei teste noi ţin
asta pe loc, inclusiv unul care reproduce exact `ReferenceError: _emit is not
defined`.

**Rezultatul, măsurat:**

```
history seeded: 2400 bars over 12 symbol/timeframe pairs
uid=2  ETHUSDT  pending_created  conf=89  SHORT     ← a intrat
```

| cont | decizii / 10 min | poziţii |
|---|---|---|
| 1 SimplyTheBest | 80 | 2 |
| **2 Mrr** | **11** | ordin în aşteptare |
| 5 | 0 | — *(chiar e dezarmat în starea lui)* |
| 11, 12, 13, 14, 15 | 80-91 | **2 fiecare** |

**De la 1 cont care primea decizii, la 7.** Zero erori după reload.

**La 20 de minute după:** contul 2 avea **2 poziţii deschise**, iar celelalte
câte 3. Şapte conturi din opt tranzacţionează.

**Al optulea (uid=5) — dovedit, nu presupus.** Prima dată am *afirmat* că e
dezarmat; apoi am verificat:

```
engine:5   atActive=false  atActiveDemo=false  atActiveLive=false  killActive=false
bursă      niciun rând în exchange_accounts  →  binance (care e gata)
stc:5      există  →  e în bucla creierului
```

Deci **e oprit de proprietarul lui**, nu blocat de sistem: are config, e pe bursa
care merge, n-are kill switch. E la o apăsare de a intra, iar în clipa în care
armează, trece prin exact acelaşi lanţ ca celelalte şapte.

**Nu l-am armat eu.** Să pornesc autotrade pe un cont pe care cineva l-a oprit ar
fi o acţiune cu bani luată din iniţiativă proprie — exact ce nu fac. Un sistem
care armează singur conturi dezarmate ar fi un bug mult mai grav decât cel
reparat azi.

Aşa că întrebarea rămasă — *un cont dezarmat chiar intră când armează?* — am
răspuns-o cu un **test permanent pe poarta reală**, pe un id care nu aparţine
nimănui, nu cu un experiment pe contul cuiva. Testul fixează: porneşte
**dezarmat** (nimeni nu e armat din greşeală), armarea deschide chiar poarta pe
care creierul o verifică prima (`isATActive`), dezarmarea o închide, iar armarea
unui cont **nu armează altul**.

Şi a scos la iveală ceva mai bun decât aşteptam. Presupusesem că trecerea pe
„live" reuşeşte şi doar nu moşteneşte steagul din demo. De fapt e **refuzată din
start**, fără credenţiale: *„Cannot switch to live — no exchange credentials
configured."* Adică un cont **nu poate ajunge la bani reali** printr-o simplă
comutare de mod. Am schimbat aserţiunea ca să fixeze garanţia asta, mai tare.

**O instabilitate de test, consemnată nu ascunsă:** `mlDslBanditEpoch.test.js` a
picat o dată în shard 1 şi a trecut la reluare (2588, exit 0), iar testul meu nou
rulează alături de el fără probleme. A fost prins automat de înregistratorul de
eşecuri construit azi-dimineaţă — `data/logs/jest-failures.log`.

### Testul care ţine tot lanţul pe loc

Verificarea pe date reale a fost făcută o singură dată, cu mâna. Am transformat-o
în test permanent care conduce **consumatorul real** (ascultătorul pe care îl
înregistrează `serverState`), nu o copie: REST → `seedHistory` → consumator →
bare în ordine → indicatori → simbol gata.

Trei lucruri pe care le-a scos la iveală chiar testul, şi care nu se vedeau altfel:

1. **Istoricul singur NU face un simbol utilizabil.** Pentru un utilizator de pe
   bursă secundară, „gata" înseamnă **preţ viu ŞI bare** — iar klinele nu poartă
   preţ. Deci seed-ul REST şi socketul viu sunt **amândouă** portante.
2. **ADX nu se calculează din 30 de bare.** Recalcularea e limitată la una la 2
   secunde, iar un backfill de 200 de bare soseşte în milisecunde — deci se
   calculează **o singură dată, pe primele 30**. În piaţă bara următoare vine
   peste minute; în test, aşteptarea limitei şi o bară în plus sunt acelaşi lucru.
3. Prima versiune a testului a dat vina pe feed, apoi pe indicator, apoi pe
   limită. **Datele mele de test erau prea cuminţi** ca să producă ADX.


### Ce rămâne
- **Cheia de bybit a contului 2 e expirată** — numai el o poate reface. În demo
  nu contează (tocmai a intrat), dar pentru execuţie reală e obligatorie.
- Observaţie de siguranţă: conturile **11-15 au `atActiveLive=true`** salvat.
  Sunt în demo, deci nu execută real; dar dacă vreunul comută pe live, AT e
  deja pornit la el.
- Un test de client instabil: `bookRender.test.tsx` a picat o dată în suita
  completă, trece 3/3 singur şi a doua oară în suită (1962, exit 0). Nu e legat
  de munca asta; îl las notat, nu ascuns.

---
