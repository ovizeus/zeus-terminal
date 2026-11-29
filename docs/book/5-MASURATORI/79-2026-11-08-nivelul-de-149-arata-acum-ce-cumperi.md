<!-- generat din docs/BOOK_OF_ALL.md linia 13044 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 2026-11-08 — Nivelul de 149$ arată acum ce cumperi

Ai cerut: *„la 149 usd sa adaugi mai multe functii ca sa ia ochii sa zica mama
fac la 149 ca am si aia si aia"*.

Lucrul care face pe cineva să zică asta nu e în primul rând o bifă în plus.
**Cardul arăta un preţ şi nimic altceva** — munca pe care nivelul de sus o
cumpăra de fapt era invizibilă. Nimeni nu vrea ce nu vede. Am făcut ambele
jumătăţi.

### Opt opţiuni noi, exclusive nivelului Custom

Fiecare e ceva ce „numele tău pe un motor existent" nu poate fi:

- **Scor de forţă 0–100** în loc de pornit/oprit — îţi spune cât de tare e
  configuraţia, nu doar că există una.
- **Merge cu aplicaţia închisă** — evaluat pe server, nu în browser. Asta e
  adevăratul diferenţiator al lui Zeus şi singurul mod în care o alertă te
  găseşte cu telefonul în buzunar.
- **Ţine fiecare semnal pe care l-a dat** — pe server, ca să-l judeci după
  istoricul lui, nu după memoria ta.
- **Urmăreşte toată lista de simboluri**, nu doar chartul deschis — devine
  scaner: îţi spune **unde** e configuraţia, nu doar dacă e aici.
- **Îşi găseşte singur nivelurile** din pivoţi reali, nu numere tastate de mână.
- **Mai multe profile de setări** salvate — unul pentru scalping, altul pentru
  swing, schimbate dintr-o apăsare.
- **Iconiţa lui proprie** în lista de indicatoare — un glyph desenat, nu o
  literă; stă lângă cele native ca un egal.
- **Export** al valorilor şi semnalelor.

### Cardul spune acum ce include fiecare nivel

Fiecare nivel îşi duce propria listă (`includes`, îngheţată, pe server), iar
cardul o afişează bifată. **Signature: 5 linii. Custom: 15.** Şi când e selectat
nivelul ieftin, extra-urile care-i lipsesc apar dedesubt ca ofertă — „Custom
adaugă încă 10, printre care…" cu buton — nu ca un perete de text. Pe nivelul de
sus nu mai insistă: să împingi un upgrade la cineva care a ales deja maximul e
doar zgomot.

Am pus şi două reguli în teste, ca lista să nu devină reclamă:
- nicio linie din Custom nu are voie să promită ceva ce Signature are deja;
- **fiecare opţiune pe care o taxez trebuie să fie menţionată în listă** —
  altfel iau bani pentru ceva ce cumpărătorului nu i s-a spus niciodată că
  primeşte.

Şi fiecare opţiune bifată ajunge în briefingul de copiat, sub „INCLUDED AT THIS
TIER", pentru că **o opţiune care nu ajunge în text e o opţiune pe care nimeni
nu o construieşte** — deşi a fost plătită.

### Un bug prins de mine, nu de teste

Poarta de preţ citea revendicări doar din câmpuri `multi` şi `select`. Şase din
opt opţiuni noi sunt **bife simple** (`bool`). Le-aş fi pus în hartă, harta le-ar
fi numit, şi **nimic nu le-ar fi citit niciodată** — adică s-ar fi vândut
gratis, în linişte. Exact clasa de bug „consumator fără producător" din care am
mai scos câteva în sesiunea asta. `_claims` citeşte acum şi bifele, şi doar
`true` revendică ceva. Mutaţia care scoate ramura omoară 6 teste.

### Dovezi

Server **10.555** teste trecute, 4 shard-uri, fiecare **exit 0**. Client **1.828**,
**exit 0**. Tipuri **0**. Mutaţii omorâte: poarta fără bife (6 teste), upsell-ul
scos (3), upsell-ul care insistă pe nivelul de sus (1).

### ✅ Reload făcut — e live (2026-11-08, 11:12)

Partea de server se vedea abia după un `pm2 reload`, iar regula e un singur
reload pe sesiune, aşa că l-am lăsat pentru decizia lui. **A cerut, l-am făcut.**

Dovada că procesul a încărcat chiar codul nou, nu doar că a repornit: procesul a
pornit la **11:12:45**, iar fişierele de server BYOI au ultima modificare la
**10:07** — deci le-a citit pe cele noi. Reporniri 1161 → 1162, `online`,
**zero erori şi zero 429** după reload. De pe disc a încărcat **38 de câmpuri**
în formular, **15 linii** pe cardul Custom şi **20 de opţiuni** taxate la Custom.
Rutele noi răspund **401** fără sesiune (există şi sunt protejate).

Reparaţiile de setări erau deja în bundle-ul servit (`index-DmEl4QEK.js`,
construit la 11:08) — alea sunt doar de client şi nu cereau reload.

---
