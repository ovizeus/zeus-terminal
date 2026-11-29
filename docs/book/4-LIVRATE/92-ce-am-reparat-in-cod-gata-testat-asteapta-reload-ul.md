<!-- generat din docs/BOOK_OF_ALL.md linia 14003 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Ce am reparat în cod (gata, testat, aşteaptă reload-ul)

**1. Supraveghetor de istoric.** La fiecare 5 minute verifică dacă vreun
simbol e sub pragul de 50 de bare şi îl reumple — **maxim 3 pe trecere**, ca
să nu provoace altă rafală. Dacă e tot refuzat, reîncearcă la următoarea
trecere. Asta înseamnă că **o pornire în timpul unui ban se repară singură**,
în loc să rămână oarbă până observă cineva. 8 teste.

**2. Mesajul de throttling nu mai inundă.** Alerta „Scheduler backpressure"
se dădea la **fiecare sondaj** în timpul unui ban — de asta ai prins-o în
captură. Acum: o dată la început, tăcere cât ţine, o reamintire după 10
minute, o dată la final. Şi scrie pe înţeles: *„Market data throttled — the
exchange is rate-limiting us"*. 8 teste. **Deja livrat** (doar client).
