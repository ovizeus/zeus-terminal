<!-- generat din docs/BOOK_OF_ALL.md linia 12255 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 2. Proiectul nu are verificare de tipuri care să funcţioneze

`client/tsconfig.json` are `"files": []` şi doar referinţe. Comanda pe care o foloseam — şi pe care ţi-am raportat-o ca „curat" de mai multe ori — **nu verifica niciun fişier.**

Comanda reală e `-p tsconfig.app.json`, şi raportează **77 de erori**, aproape toate vechi de luni:

- `togInd('ema', e.currentTarget)` în `ChartControls` — funcţia primeşte un argument, e chemată cu două (4 locuri)
- `bootstrapMisc.ts` — şase accesări pe valori posibil `null`
- `LiqMapPanel` — doi importuri moarte, un apel cu argumente lipsă
- fişiere de test cu tipuri incomplete

Vite transpilează **fără** să verifice tipurile, deci nimic nu le-a semnalat niciodată. Nu sunt neapărat bug-uri vii, dar **niciunul n-a fost vreodată citit de cineva.**

**Reparaţia ar fi:** comanda corectă în `package.json` ca `npm run typecheck`, apoi curăţarea celor 77 pe loturi. Prima parte e de un minut; a doua e o treabă de sine stătătoare.

---
