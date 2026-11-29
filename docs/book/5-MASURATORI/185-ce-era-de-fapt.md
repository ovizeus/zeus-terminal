<!-- generat din docs/BOOK_OF_ALL.md linia 14108 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Ce era de fapt

Două surse diferite: banda de sus vine pe WebSocket (neatinsă de ban), harta vine dintr-o interogare REST adâncă, pornită la cerere — exact clasa suprimată în ban. Panoul nu era stricat; **mesajul era fals**. `bookFeed._fetchDeep` făcea `if (!res.ok) { _deepFail++; return null }` şi arunca motivul, deşi motivul era deja în corpul răspunsului sintetic (`reason`). Aceeaşi clasă cu `bybitFeed._emit`: eroarea exista, nimeni n-o citea.
