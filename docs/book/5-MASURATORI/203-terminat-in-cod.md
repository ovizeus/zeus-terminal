<!-- generat din docs/BOOK_OF_ALL.md linia 12617 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Terminat în cod

| | |
|---|---|
| reconectare la revenirea din fundal | livrată, testată pe **socluri TCP reale** |
| potopul de 19–33k linii/zi | **0**, dovedit capăt-la-capăt (210 interogări → 2 linii) |
| testele scriau pe producţie | închis, `md5` identic înainte/după, cu gardă permanentă |
| verificare de tipuri | de la „nu exista" la **0 erori**, plus 2 bug-uri reale găsite |
| trei rute inaccesibile | şterse, cu gardă contra reapariţiei |
| cheie de bursă moartă = ecran care minte | reparat, userul vede acum în aplicaţie |
| „opreşte LONG-urile" | **RETRACTAT cu date** |

**27 de commit-uri. 10.465 teste server, 1.795 client, 0 erori de tip.** Server viu: zero erori, zero 429, zero linii de potop.
