<!-- generat din docs/BOOK_OF_ALL.md linia 14072 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Ce am găsit pe drum şi am reparat

| | |
|---|---|
| soclul care raporta OPEN fiind mort | reconectare la revenire, dovedită pe **socluri TCP reale** |
| 19–33 mii de linii de log pe zi | **2 linii per episod**, dovedit capăt-la-capăt |
| **testele scriau pe baza de PRODUCŢIE** | izolate; `md5` identic înainte/după, cu gardă |
| verificarea de tipuri nu verifica nimic | **77 → 0**, plus 2 bug-uri reale tăcute de luni |
| 3 rute inaccesibile | şterse, cu gardă contra reapariţiei |
| ecranul spunea „verified" despre o cheie moartă de 4 luni | adevărul la user **şi** la tine, cu drum de reparare |
| instabilitatea din teste | **găsită şi reparată** — o asertare de ceas care cerea exact zero |
