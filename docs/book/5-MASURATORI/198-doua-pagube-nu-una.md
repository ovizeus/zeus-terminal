<!-- generat din docs/BOOK_OF_ALL.md linia 12782 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Două pagube, nu una

1. **Semantică:** `_peakEquity` e comentat „highest equity **today**", iar `resetDaily()` — documentat „call on day change" — **nu e chemat nici el**. Dacă s-ar porni colectarea fără reset, vârful ar deveni unul **de-a pururi**, iar userul ar rămâne „în drawdown" permanent după un singur maxim vechi.
2. **Creştere nemărginită:** `_equityCurve` e o hartă de tablouri la care se adaugă la fiecare eveniment şi nu se curăţă niciodată. Azi e inofensiv fiindcă e goală — **dar devine o scurgere de memorie exact în clipa în care cineva porneşte colectarea.**

Deci reparaţia nu e „cheamă `trackEquity`". E **`trackEquity` la închiderea poziţiei ŞI `resetDaily` la schimbarea zilei**, altfel aprinzi o protecţie care se strică singură în timp.
