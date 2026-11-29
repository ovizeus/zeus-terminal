<!-- generat din docs/BOOK_OF_ALL.md linia 14336 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Deschis

- De ce a tăcut `atStarvationWatch`.
- `continue`-ul mut de la `serverBrain.js:997` — un simbol sărit ore întregi ar trebui să lase un rând, pe muchie.
- Self-heal: după `initial: true`, preţul rămâne nesetat dacă citirea vie nu merge.

### ✅ 2026-11-12 17:42 UTC — b381 PORNIT, conturile de pe Binance primesc din nou decizii

Operatorul a dat acordul („dacă e să faci reload, fă-l tu"). Un singur `pm2 reload` la 17:42:25 UTC (restart nr. 1171).

**Înainte de reload:** era activ un ban de 418 pe testnet (id 2681, de la 13:06 UTC până la 18:26 UTC). Rândul din bază începe cu `[family:testnet]` — prima rulare pe viu a etichetei din b380. Martorul arată presiune mainnet 0,031 şi testnet 0; cererea respinsă: `signer:GET /fapi/v2/positionRisk`. Banul nu a atins datele publice de pe mainnet, deci reload-ul în timpul lui a fost sigur.

**Măsurat după reload:**
- `[ALT_WS_FEEDS=ON]` pentru toate cele 7 simboluri (17:42:27–17:42:30). Niciun rând „skipping initial candle fetch".
- `brain_decisions` în 2 minute (17:43–17:45 UTC): uid 1, 5, 11, 12, 14, 15 = 22 fiecare, uid 13 = 23. Înainte: 0 pe oră din 11 nov 22:00 UTC.
- Semnatarul a reîncărcat banul din bază cu familia lui; `createListenKey` şi reconcilierea uid=1 au fost refuzate local (aşteptat, sunt cereri de testnet).
- Nicio eroare nouă şi niciun circuit deschis după pornire.
- Offsite 12 nov: OK la 03:43 UTC (364 MB).

**Poziţii demo închise la revenirea preţului (toate la preţul curent, nu la nivelul stopului/ţintei):**

| Cont | Poziţie | Intrare → Ieşire | PnL |
|---|---|---|---|
| uid=2 | ETHUSDT LONG | 2128,98 → 2010,22 | −533,25 |
| uid=2 | SOLUSDT LONG | 83,18 → 81,35 | −247,47 |
| uid=2 | BNBUSDT LONG | 689,07 → 655,90 | −962,30 |
| uid=11, 12, 13, 14 | BNBUSDT SHORT | 688,52 → 655,90 | +473,64 fiecare |
| uid=15 | SOLUSDT SHORT | 86,40 → 81,35 | +23,28 |

**Ce înseamnă cifrele:** cât timp preţul a fost îngheţat, stopurile nu s-au executat. BNB LONG al uid=2 avea SL la 679,41 şi a ieşit la 655,90; ETH avea SL la 2107,26 şi a ieşit la 2010,22. Pierderea uid=2 (−1.743,02 în total) e mai mare decât ar fi fost cu date vii, iar câştigurile shorturilor sunt umflate din acelaşi motiv. Cifrele acestor 8 închideri nu sunt bune pentru nicio statistică.

**Greşeala mea de prognoză:** spusesem că shorturile BNB ale uid 11–14 rămân deschise. Preţul trecuse de ţintă în timpul îngheţului şi s-au închis toate.

**uid=2:** KILL SWITCH la 17:42:28 (pierdere −533,25 ≤ −500, 5% din 10.000). Nu mai primeşte decizii după asta. Protecţia a lucrat cum e scrisă; nu am atins-o.

**Rămâne deschis:** tăcerea `atStarvationWatch`; `continue`-ul mut de la `serverBrain.js:997`; self-heal care nu setează preţul; creşterea bazei (3,46 G); sursa banurilor de testnet (`positionRisk` din reconciliere la 2 minute).

### 🧮 2026-11-12 — MAP: dunga cumulată şi totalul de la capăt (doar client, fără reload)

**Cerut de operator** (două capturi în `data/book_uploads`, Coinglass şi Zeus): să se vadă dintr-o privire unde sunt mai multe lichidări, deasupra sau dedesubtul preţului, „cu dungă şi la capăt totalul", pe datele reale.

**Ce s-a făcut**, pe scara din tabul MAP (lichidări MĂSURATE, nu prezise):
- o dungă care porneşte de la preţ şi adună în afară, separat în sus şi în jos;
- ambele părţi pe ACEEAŞI scară (partea mai grea = lăţimea întreagă), altfel ambele dungi ar atinge marginea şi nu s-ar vedea care e mai mare;
- la capătul de sus „Above price", la cel de jos „Below price": număr de lichidări, procent din cele două părţi şi totalul în dolari; partea mai grea e scoasă în evidenţă;
- treapta cea mai mare de pe fiecare parte e marcată cu galben;
- treapta de la preţ nu intră în niciuna din părţi (îşi arată suma pe marcajul PRICE, ca înainte).

**Fişiere:** `client/src/liqmap/scale.ts` (`ladderSides`, pură), `client/src/components/dock/LiqMapPanel.tsx` (`MapView`, `SideTotal`), `client/src/styles/liqmap.css`. Test: `liqmap/__tests__/ladderSides.test.ts` (7). Mutaţie: scara făcută per-parte → 1 test roşu; refăcut → verde. Client 1.998 teste, typecheck curat, build ca `zeus`.

**Neverificat:** nu am randat pagina într-un browser (fără Playwright pe VPS-ul viu). Aşezarea o confirmă operatorul pe telefon.

**Diferenţa faţă de Coinglass, de ţinut minte:** la ei dunga adună lichidări ESTIMATE care ar urma dacă preţul ajunge acolo; la noi adună lichidări care S-AU ÎNTÂMPLAT în fereastra aleasă (4H…90D).

### 🧮 2026-11-12 — BOOK: aceeaşi dungă pe profilul din dreapta (doar client, fără reload)

Cerut de operator după MAP: „da, pune dunga şi pe book".

- Pe coloana COB (carnetul de acum) se desenează o dungă care adună ordinele în aşteptare de la spread în afară: vânzările în sus, cumpărările în jos. Ambele pe aceeaşi scară, deci dunga care ajunge mai departe e partea mai groasă.
- La capătul de sus şi de jos al coloanei apare totalul scurt (ex. `24M`).
- Sub hartă, două casete cu cifra întreagă şi procentul: „Asks resting above" şi „Bids resting below"; partea mai grea e galbenă.
- Sunt ordine în aşteptare din banda DESENATĂ (la zoom se schimbă), nu lichidări.

**Fişiere:** `client/src/bookmap/book.ts` (`cobCumulative`, pură), `LiqMapPanel.tsx` (pasul 6 din desen + casetele), `liqmap.css`. Test: `bookmap/__tests__/cobCumulative.test.ts` (5). Client 2.003 teste, typecheck curat, build ca `zeus`.

**Neverificat:** nerandat în browser; aşezarea o confirmă operatorul pe telefon.

### 🧮 2026-11-12 — BOOK: totalul mutat pe o dungă punctată cu etichetă (doar client)

**Văzut de operator pe telefon:** totalul scris în colţul pânzei se călca pe preţul de pe axă („72,54M" — preţ şi total lipite). Greşeala mea: am pus cifra exact unde stă eticheta axei şi nu am randat.

**Reparat, ca la Coinglass:** de la capătul fiecărei curbe pleacă spre stânga, peste hartă, o dungă punctată; la capătul ei din stânga e o etichetă plină — „Asks $54.15M" (portocaliu) sus, „Bids $48.46M" (cyan) jos. Colţurile pânzei rămân doar ale preţului. Lângă butonul FIT eticheta se mută la dreapta lui. Casetele de sub hartă au rămas.

Fişier: `LiqMapPanel.tsx` (pasul 6). Typecheck curat, build ca `zeus`. Nerandat în browser — confirmă operatorul.

### 🧮 2026-11-12 — BOOK: cifrele profilului, roşii şi verzi, în fâşia lor (doar client)

**Cerut de operator:** cifrele din dreapta (3.5M, 4.3M…) se îmbinau cu barele şi cu curba — „dă rău la ochi". Doar cifrele, nimic altceva.

- Harta se opreşte cu 34px mai devreme; după coloana de bare vine o fâşie doar pentru cifre.
- Cifrele: roşu (`#ff6b6b`) pentru vânzări, verde (`#4be38f`) pentru cumpărări, bold 9px. Barele şi harta rămân cyan/chihlimbar — regula „nu roşu/verde" din `book.ts` rămâne pentru ele; excepţia e cerută explicit de operator, numai pentru cifre.
- Dunga punctată a totalului se opreşte la capătul barelor. Eticheta „COB →" a fost scoasă (stătea în fâşia cifrelor).

**Greşeala mea:** am lansat build-ul în acelaşi lanţ cu testele şi s-a servit un pachet cu un test roşu (`bookRender.test.tsx` — ţinea geometria veche a COB-ului). Testul a fost adus la geometria nouă şi întărit (nicio bară în fâşia cifrelor). Client 2.003 verzi, typecheck curat. De acum build-ul se face DUPĂ ce suita e verde, nu alături.

Nerandat în browser — confirmă operatorul.

### 🧮 2026-11-12 — BOOK: lângă total, preţul celui mai gros nivel (doar client)

**Cerut de operator:** lângă „Asks"/„Bids" cu totalul, şi preţul la care e maxima, pe aceleaşi linii, fără să se calce.

- Lipit de eticheta plină a totalului, o a doua casetă cu contur: `max 6.1M @ 71,790` — suma celui mai gros nivel de pe partea aceea şi preţul lui.
- Se scrie doar dacă încape până la bare, cu loc de dungă după ea; altfel forma scurtă (`max @ 71,790`, apoi `@ 71,790`), altfel nimic. Nu se taie şi nu se calcă pe bare.
- O săgeată galbenă mică, la marginea barelor, arată rândul zidului.
- Acelaşi text apare şi în casetele de sub hartă, sub „Asks resting above" / „Bids resting below".
- Preţul e mijlocul rândului de pe grilă (rândul are câţiva dolari pe BTC), nu preţul exact al unui ordin; tabelul „Thickest resting levels" rămâne sursa pentru preţul exact.

**Fişiere:** `bookmap/book.ts` (`cobPeak`, `rowToPrice`, `fmtBookPrice`), `LiqMapPanel.tsx`, `liqmap.css`. Test: `bookmap/__tests__/cobPeak.test.ts` (7). Suita verde ÎNAINTE de build: client 2.010, typecheck curat. Nerandat în browser — confirmă operatorul.

### 🗺️ 2026-11-12 — HEATMAP: axe, profil, maxime, totaluri, scară de culoare (doar client)

Operatorul a cerut mai multe detalii pe heatmap, cu propunerea ÎNAINTE de cod. Din 7 propuneri a ales 1–6; a 7-a (atingi un pătrat şi vezi detaliile) rămâne pentru după, fiindcă schimbă gestul de zoom.

Înainte harta avea doar pătrate şi o linie: nu se putea citi nici preţul, nici ora. Acum, totul calculat din celulele măsurate trimise de server (`{t, pct, longUsd, shortUsd, n}`), fără nicio estimare:

1. **Axa de preţ** în dreapta: preţuri rotunde, linii fine peste hartă, preţul curent scris pe linia galbenă.
2. **Axa de timp** jos: ore (fereastră ≤ 2 zile) sau date, în fusul celui care priveşte; ultimul reper e „Now".
3. **Profil pe preţ**: bare cu tot ce s-a lichidat la fiecare nivel pe toată perioada (long + short), dunga cumulată de la preţ în sus şi în jos pe aceeaşi scară, totalul scurt la capete.
4. **Cele două maxime**: dungă punctată + etichetă „Longs max $X @ preţ" şi „Shorts max $X @ preţ". Dacă cele două etichete ar cădea una peste alta, a doua se mută după prima; dacă nu încape, rămâne doar dunga.
5. **Totaluri sub hartă**: Longs liquidated / Shorts liquidated / Above price / Below price, cu sumă, procent şi partea mai grea în galben.
6. **Scara de culoare**: cât valorează un pătrat de la stins la aprins, cu aceeaşi funcţie care colorează harta.

**De ţinut minte:** totalurile numără doar lichidările din intervalul de preţ DESENAT, nu tot istoricul din antet (serverul taie ce e în afara ferestrei). Numărul de lichidări dintr-o celulă nu e despărţit pe părţi, deci e atribuit părţii care domină celula.

**Reparat în trecere:** numărul de rânduri presupunea treapta fixă de 0,25%; acum vine din `heat.bucket`, ca la zoom.

**Fişiere:** `client/src/liqmap/heat.ts` (nou, pur), `LiqMapPanel.tsx` (`HeatView`), `liqmap.css`. Test: `liqmap/__tests__/heat.test.ts` (18). Suita verde înainte de build: client 2.028, typecheck curat. Nerandat în browser — confirmă operatorul.

### 🗺️ 2026-11-12 — HEATMAP: atingi un pătrat şi vezi ce e în el + roşu/verde de pe chart (doar client)

**Cerut de operator:** punctul 7 rămas de la heatmap, şi culorile hărţii schimbate în roşul şi verdele lumânărilor de pe chart.

- **Atingerea alege un pătrat.** Sub hartă apare o casetă cu intervalul de timp (ora locală), preţul nivelului şi distanţa în %, longuri lichidate, shorturi lichidate, numărul de lichidări şi totalul. Pătratul ales are contur alb şi două linii fine până la axe. Atingerea departe de orice pătrat (sau ×) închide caseta.
- O coloană are sub 3px pe telefon, deci se alege cel mai apropiat pătrat CU DATE pe o rază de 16px, nu „cel de sub deget".
- Alegerea se ţine ca cheie (coloană + nivel): după zoom sau la date noi, dacă pătratul nu mai există, caseta dispare singură.
- **Zoom-ul s-a mutat** de pe pânză pe butonul „+ Zoom" din colţul hărţii. Ieşirea din zoom rămâne în antet, ca înainte. Testul vechi care cerea zoom la atingerea pânzei a fost schimbat deliberat (gestul s-a schimbat la cererea operatorului).
- **Culorile:** long lichidat = `#ff3355`, short lichidat = `#00d97a` (din `marketDataChart.ts`). Doar pe HEATMAP: pătrate, profil, etichetele maximelor, scara de culoare, legenda şi casetele. MAP, LIVE şi BOOK rămân chihlimbar/cyan.

**Fişiere:** `liqmap/heat.ts` (`HEAT`, `heatCellColor`, `heatLayout`, `nearestCell`, `cellTimeRange`, `fmtCellTime`), `LiqMapPanel.tsx`, `liqmap.css`. Teste: `heatTap.test.ts` (12), `liqMapRender.test.tsx` (+1, 1 schimbat). Suita verde înainte de build: client 2.041, typecheck curat. Nerandat în browser — confirmă operatorul.

### 🗺️ 2026-11-12 — HEATMAP: buton „− Zoom" lângă „+ Zoom" + miliarde pe eticheta scurtă (doar client)

- **Cerut de operator:** lângă „+ Zoom" şi un „− Zoom", ca să se vadă. E stins cât timp nu eşti în zoom; după un pas înăuntru se aprinde şi iese câte un pas (acelaşi `onLiqOut` ca butonul din antet).
- **Văzut în captura lui:** totalul de la capătul dungii scria „6698M". Eticheta scurtă nu ştia miliarde. Acum `fmtShortUsd` scrie „6.7B". Greşeala mea: refolosisem formatul din BOOK, unde sumele nu ajung la miliarde.

Fişiere: `liqmap/heat.ts` (`fmtShortUsd`), `LiqMapPanel.tsx`, `liqmap.css`. Teste: `heatTap.test.ts` (+1), `liqMapRender.test.tsx` (zoom out). Suita verde înainte de build: client 2.042, typecheck curat.

### 🎨 2026-11-12 — MAP şi LIVE: roşu/verde de pe chart (doar client)

Cerut de operator după HEATMAP: aceleaşi culori şi pe MAP şi LIVE. Long lichidat = `#ff3355`, short lichidat = `#00d97a` (`HEAT` din `liqmap/heat.ts`, prin `sideColor` în `LiqMapPanel.tsx`).

- MAP: barele scării şi pătratul de pe marcajul PRICE. Dunga cumulată a devenit albă, iar capetele „Above/Below price" au margine neutră — altfel erau patru culori pe aceeaşi scară (două pentru long/short, două pentru sus/jos).
- LIVE: punctul şi eticheta de parte de pe fiecare rând.
- Neschimbat, dinadins: PREDICT, BOOK, acoperirea din antet şi accentul portocaliu al panoului (taburi, simbol activ) — rămân pe `LIQ`/`BOOK`. Nu au fost cerute.

Suita verde înainte de build: client 2.042, typecheck curat. Nerandat în browser — confirmă operatorul.

### 🧲 2026-11-12 — MAGNETUL pe HEATMAP şi BOOK, tras din PREDICT (doar client)

**Cerut de operator:** unde trage magnetul, până la ce preţ şi cât la sută; „real, nu fake" — când nu are date să scrie că adună date, iar când le strânge să le afişeze. Propunerea a fost discutată ÎNAINTE de cod.

**Hotărât:** magnetul e cifra lui PREDICT (`/api/market/liq-predict`), nu un al doilea calcul — două taburi care socotesc separat ajung să spună lucruri diferite.

- **HEATMAP:** linie violet punctată la preţul-ţintă, cu etichetă în dreapta hărţii („Magnet ↑ 73,900 +3.31%"). Dacă s-ar călca pe eticheta unei maxime, urcă sau coboară un rând. Dacă ţinta e în afara hărţii, nu se desenează o linie la margine: apare doar „… · off map", sus sau jos.
- **BOOK:** doar caseta de text deasupra hărţii. Cartea e lată de ~±0,3%, ţinta stă de obicei mult mai departe.
- **Caseta (aceeaşi în ambele taburi):** titlu, apoi distanţa în % şi în dolari faţă de preţul de ACUM, dolarii şi numărul de lichidări din grămadă, puterea; dedesubt dovada pe orizonturi, prin `liftLabel` (CALIBRATING x/y până când serverul are destule cazuri, apoi rata faţă de rata de bază). Eticheta „edge not proven yet" devine „measured edge" doar când un orizont măsurat are raport ≥ 1,15.
- **Stările fără cifră, fiecare cu textul ei:** „Collecting data for magnet" (nimic primit încă), „Magnet is measured for BTC and ETH only" (alte pieţe — serverul calculează doar aceste două), „No magnet right now" + motivul serverului, „Magnet ↑ up — no price cluster mapped yet".

**Pe viu la 19:38–19:52 UTC:** BTC magnet UP spre 73.900 (putere 48), ETH magnet DOWN spre 1.992 (putere 62) — din `liq_predict_snapshots`.

**De ţinut minte:** avantajul magnetului rămâne NEDOVEDIT până ies orizonturile din calibrare; caseta o spune singură. Predict se aduce acum şi când eşti pe HEATMAP sau BOOK (ruta serveşte rezultatul din tick, nu cere bursei).

**Fişiere:** `liqmap/magnet.ts` (nou, pur), `LiqMapPanel.tsx` (`MagnetStrip`, linia din `HeatView`, `BookView`), `liqmap.css`. Test: `liqmap/__tests__/magnet.test.ts` (13). Suita verde înainte de build: client 2.055, typecheck curat. Nerandat în browser — confirmă operatorul.

### 🧲 2026-11-12 — Magnetul mutat pe axă (HEATMAP) + „+ Zoom / − Zoom" în BOOK (doar client)

**Văzut de operator pe telefon:** eticheta magnetului stătea în mijlocul heatmap-ului, peste pătrate şi peste eticheta „Longs max" — acoperea exact zona pe care voia s-o atingă. Greşeala mea: am pus-o pe hartă fără să o văd randată.

- **HEATMAP:** pe hartă rămâne doar dunga violet punctată; preţul magnetului e acum un cartuş violet pe AXA de preţ, ca preţul curent (galben). Dacă cele două ar cădea unul peste altul, cel violet se mută cu un rând. În afara hărţii: fără dungă, doar săgeată + preţ la capătul axei. Detaliile rămân în caseta de sub hartă.
- **BOOK:** butonul FIT a fost înlocuit cu „+ Zoom" şi „− Zoom", ca pe HEATMAP (cerut de operator). „+ Zoom" intră un pas pe centrul hărţii (sau pe preţul deja ales); atingerea hărţii face în continuare zoom pe nivelul atins. „− Zoom" e stins când nu eşti în zoom; ieşind până la capăt ajungi la cartea întreagă. Adâncimea desenată (ex. „±0.05%") apare lângă butoane doar în zoom.
- **Eticheta de dovadă a magnetului** are acum trei stări, nu două: „measured edge", „no edge measured so far" (orizonturi măsurate, fără avantaj) şi „edge not proven yet" (încă în calibrare). Captura lui arăta 1H „11% vs 12% base ×0.9" şi 4H „19% vs 28% base ×0.7" sub eticheta „not proven yet" — prea blând faţă de ce spun cifrele.

**De ţinut minte (din datele reale, 12 nov):** pe BTC magnetul NU are avantaj măsurat pe 1H şi 4H (sub rata de bază); 24H e în calibrare (16/30, ~13 zile).

Teste schimbate deliberat în `bookRender.test.tsx` (FIT nu mai există). Suita verde înainte de build: client 2.055, typecheck curat. Nerandat în browser — confirmă operatorul.

### 🧲 2026-11-12 — Magnetul colorat după direcţie (doar client)

Cerut de operator: magnetul roşu/verde după long/short, în ambele taburi. Magnet în SUS = verdele de pe chart (`#00d97a`), în JOS = roşul (`#ff3355`): caseta (HEATMAP şi BOOK), dunga punctată şi cartuşul de pe axa heatmap-ului. Stările fără direcţie („Collecting data…", „No magnet right now", „measured for BTC and ETH only") rămân gri. Violetul nu mai e folosit pentru un magnet viu.

Suita verde înainte de build: client 2.055, typecheck curat. Nerandat în browser — confirmă operatorul.
