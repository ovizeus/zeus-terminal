<!-- generat din docs/BOOK_OF_ALL.md linia 14866 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## ⬛ 2026-11-16 — Badge-ul „TRADING" care ticaia + zona neagra de jos (doar client)

**Badge-ul de stare din antetul creierului („🔴 TRADING") ticaia si rupea aplicatia.** Acelasi tipar ca bara MTF: `updateBrainState` scria `#brainStateBadge` cu clasa `brain-state-badge` (fara stil, text mare), `renderBrainCockpit` cu `znc-state` (mic, cu chenar). Alternau la fiecare ciclu, randul din antet se rupea. Scos scriitorul fara stil (starea pentru store ramane); badge-ul are acum latime constanta (`min-width: 11ch`, fara rupere), ca SCANNING / TRADING / ARMED sa nu mai schimbe latimea. Cautand tot tiparul in cod (acelasi id, clase de baza diferite) a mai iesit unul: bannerul PROTECT primea in doua locuri clasa `protect-banner`, fara stil — acum `znc-protect` peste tot.

**Zona neagra jos la intrarea in aplicatie (pana la scroll sus de tot).** Nu am putut reproduce pe telefon. Din poze: taietura e dreapta, prin mijlocul iconitelor — zone de pagina NEDESENATE, nu continut lipsa. Asta face Chrome pe Android cand memoria grafica pentru desen nu ajunge. Ce ocupa memoria si am redus:
- creierul v7 redesena canvas-ul (1080×1080 pe un telefon 3×, cu umbre si blur) la 60 de cadre pe secunda si cand nu era pe ecran — acum nu deseneaza deloc in afara ecranului (inregistrarea merge; o poza la intrare se face oricum) si densitatea e plafonata la 2×;
- stratul de linii de scanare al cockpit-ului (`.znc-scanlines`, cat tot cockpit-ul, mii de px) era mutat la infinit cu `translateY` — acum static.
Verificat si exclus: pull-to-refresh muta continutul doar in jos; cockpit-ul taie ce iese din el (`overflow: hidden`), deci liniile nu lungeau pagina; problema veche (BUG-T8, scroll blocat in spatele modalelor) e reparata de `scrollLock`. ⚠️ Daca negrul mai apare, urmatorii suspecti sunt cele 16 `backdrop-filter` si cele ~130 de animatii infinite din cele doua foi de stil.

Teste noi: 6 (antet, banner, straturi grafice, creierul oprit in afara ecranului). Client 2.221 verzi.
