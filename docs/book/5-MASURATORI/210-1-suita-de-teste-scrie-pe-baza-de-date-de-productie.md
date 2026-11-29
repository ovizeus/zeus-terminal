<!-- generat din docs/BOOK_OF_ALL.md linia 12243 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 1. Suita de teste scrie pe baza de date de PRODUCŢIE

Descoperit când migrarea 425 a apărut pe baza vie **fără niciun reload** — procesul nu repornise (1154 reporniri, 27 de minute uptime).

Cauza: mai multe teste fac `require('server/services/database')`, iar modulul deschide **fişierul real** din `data/zeus.db` şi **rulează migrările la încărcare**.

De data asta a fost inofensiv: `CREATE TABLE IF NOT EXISTS`, zero rânduri. **Dar o migrare distructivă s-ar aplica pe producţie dintr-o simplă rulare de teste.** Nimeni n-ar observa până nu lipsesc date.

**A doua faţă a aceleiaşi probleme:** un test din shard 2 a picat o dată şi a trecut la următoarele două rulări, cu `db locked` în log. Testele se calcă unele pe altele pe acelaşi fişier. Un eşec instabil într-o suită e mai rău decât unul constant — te învaţă să re-rulezi în loc să citeşti.

**Reparaţia ar fi:** o variabilă de mediu pentru calea bazei, iar suita să ruleze pe o copie temporară. Atinge multe teste, deci nu e o schimbare de făcut la 2 noaptea fără acordul lui.
