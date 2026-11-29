<!-- generat din docs/BOOK_OF_ALL.md linia 14890 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## ⬛ 2026-11-16 (2) — zona neagra la intrare: cauza era restaurarea scroll-ului

Dupa reparatia de dimineata (desenul creierului oprit in afara ecranului, liniile de scanare statice) operatorul a trimis o poza noua: tot negru jos, „la intrare". Detaliul care lipsea: **la intrare pagina nu era sus**, ci pe chart, la jumatatea ei. Browserul RESTAURA singur pozitia de scroll de la vizita anterioara (`history.scrollRestoration` era pe `auto`, nimic nu-l controla), iar din 15 nov actualizarea automata reincarca aplicatia singura. Restaurarea se facea inainte ca restul paginii sa fie construit si desenat; zona de sub ce era gata ramanea neagra, iar urcand pana sus pagina se redesena — exact simptomul descris („nu se duce pana nu dau scroll sus de tot").

Reparat: `core/scrollBoot.ts`, chemat in `main.tsx` — restaurarea pe `manual`, sus la pornire, la `load` si la revenirea dintr-o pagina tinuta in cache (`pageshow.persisted`). Reparatiile de dimineata raman (reduc memoria grafica), dar nu erau cauza. ⚠️ Lectie: am tratat simptomul („zone nedesenate") fara sa intreb UNDE era pagina la intrare; poza a doua o arata limpede.

Teste: `scrollBoot.test.ts` (3). Client 2.235.
