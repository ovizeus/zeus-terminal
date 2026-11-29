<!-- generat din docs/BOOK_OF_ALL.md linia 13338 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 2026-11-08 — Mesajele de pe ecran: instituţionale, nu galbene

Cererea, din captură: *„ala care scrie zeus terminal test alert working… fale
altfel mai pro… mai institutional"*.

### Ce era

**Un singur stil, hardcodat, pentru tot:** text chihlimbariu `#f0c040` pe o
casetă `#1a2530`, 10px — indiferent ce spunea mesajul. Un „saved" de rutină şi
un ordin eşuat arătau identic, iar galbenul făcea totul să pară un avertisment
pe care nu trebuie să acţionezi. **Exact aşa înveţi pe cineva să ignore şi
mesajul care contează.**

Şi mai era ceva, mai grav decât culoarea: era **un singur element, refolosit**.
Al doilea mesaj îl ştergea în tăcere pe primul — iar cu regulile noi de alerte,
care se dau mai des, o lichidare putea şterge o alertă de balenă apărută cu o
clipă înainte.

### Ce e acum

**Textul rămâne neutru la orice nivel**, iar înţelesul e purtat de o muchie
subţire colorată şi un punct. Colorarea propoziţiilor întregi era partea
amatoricească; un panou liniştit cu o singură margine colorată e ce folosesc
birourile de tranzacţionare. **Chihlimbariul înseamnă din nou avertisment
adevărat.**

- colţuri drepte (3px), nu bule de notificare de telefon
- etichetă în majuscule **doar** unde o merită — `Error`, `Warning`. A pune
  „INFO" pe fiecare linie de rutină e zgomot care se preface a fi rigoare, şi ar
  eticheta inutil alerte care deja îşi spun numele („BID WALL", „RSI OVERBOUGHT")
- **ora la care s-a dat**, în dreapta. Pe un birou de tranzacţionare asta nu e
  decoraţiune: aşa deosebeşti un mesaj pe care l-ai citit acum un minut de unul
  care tocmai a sosit
- **până la 3 mesaje deodată**, cel vechi iese primul
- respectă „reduced motion"

Nivelul se ghiceşte din cuvinte **doar când apelantul nu-l spune**, şi
**îngust**: 189 de locuri cheamă `toast` fără nivel, iar a ghici în direcţia
zgomotoasă ar transforma iar totul în avertisment — chiar lucrul care se repară.
Scara de cote Binance pe care ai pomenit-o are acum nivelul **spus explicit**:
„rising" şi „high" sunt avertismente, iar „at gate threshold" e eroare — e vârful
scării şi nu are voie să arate ca celelalte două.

**Semnătura funcţiei a rămas neschimbată**, deci niciunul dintre cele 189 de
apeluri n-a trebuit atins.

### Un bug real găsit de teste

Puneam `border` şi apoi `border-left` în acelaşi `cssText` — o scurtătură care
se bate cu o proprietate lungă, şi care supravieţuieşte depinde de parser.
Accentul, adică **tot semnalul**, se putea pierde. Acum e setat separat, explicit.

### Aspectul final, ales de el

Am ghicit o dată şi i-am arătat trei variante cu schiţe. A ales **două
rânduri** — titlul alertei cu majuscule în culoarea de accent, detaliul dedesubt
neutru — şi **sus, sub antet**, nu jos peste chart.

Titlul şi corpul **existau deja separat** în `sendAlert`, dar erau lipite cu
`title + ': ' + body`. Exact lipirea aia făcea ca o alertă să arate ca orice alt
rând de text. Acum se trimit separat.

Poziţia foloseşte variabila proprie a aplicaţiei, `--zt-content-top` (120px
desktop / 80px telefon), **nu un număr ghicit dintr-o captură** — deci rămâne
corectă dacă antetul se schimbă.

### 🔴 Un bug al meu, prins de el într-o captură

> `VOLUME SPIKE: BTCUSDT 4h: 3,511 · 0.2× the usual`

**O cincime din volumul obişnuit, anunţată ca spike.** Pragul era absolut, iar
pe BTCUSDT pe 4h fiecare lumânare are mii — deci trăgea tot timpul. Textul
alertei chiar o spunea, cu cifra mea: „0.2× the usual".

Eu scrisesem regula **literal după eticheta de pe ecran** („Threshold (BTC per
candle)"), şi aveam dreptate că eticheta e ce setează el — dar un lucru numit
*spike* trebuie să fie **chiar** un spike. Acum cere **ambele**: pragul de
mărime (care ţine pieţele subţiri liniştite) **şi** cel puţin 2× media proprie
a pieţei. Fără medie nu se pronunţă deloc — a striga „spike" e greşeala mai
zgomotoasă şi mai proastă.

Cazul real din captură e acum fixat ca test de regresie, cu cifrele lui.

### Mic, şi „din ceaţă"

Cererea lui: *„sa fie ceva micut asa sa nu deranjeze scris mic sa apara ca din
ceata si sa dispara la fel"*.

Text 10px, titlu 9px, accent 2px, umbre mai discrete, panoul puţin mai
transparent. Intrarea şi ieşirea se fac printr-o **estompare care se limpezeşte**
(`blur(7px) → 0`), nu doar din opacitate: opacitatea singură se citeşte ca o
clipire, estomparea e cea care-l face să se ivească încet. Iese la fel, puţin
mai lent, ca să se stingă din atenţie, nu să fie smuls. Pentru cine a cerut
„reduced motion", estomparea dispare complet — acolo tocmai limpezirea bruscă ar
fi partea agresivă.

### 🔎 Ce a scos la iveală testul despre ceaţă

Testele au arătat că **tot blocul de `cssText` era respins în jsdom**, deci
elementul se randa complet nestilizat acolo. Aceeaşi clasă de problemă ca
scurtătura de `border` de dimineaţă: **o singură declaraţie pe care parserul n-o
înghite duce tot blocul cu ea.** Acum stilul se pune **proprietate cu
proprietate** — o proprietate, un rezultat — ceea ce a şi dat testelor acoperire
reală pe aspect, nu doar pe text.

### Dovezi

Client **1962** teste, **exit 0**. Tipuri **0**. **+38 teste** (11 pe temă, 19 pe
randare, plus regresiile de volum), inclusiv că textul rămâne neutru la toate nivelurile, că stiva scoate
cel mai vechi, că `dur = 0` rămâne pe ecran (mai mulţi apelanţi se bazează pe
asta) şi că un mesaj nu randează markup primit din afară. Stilul vechi
(`#1a2530` + `#f0c04044`) **nu mai există în bundle-ul servit**.

Doar client, deci **fără reload** — se vede la refresh. Butonul **„Test
Notification"** din panoul de alerte arată exact cum e.

---
