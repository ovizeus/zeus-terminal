<!-- generat din docs/BOOK_OF_ALL.md linia 12179 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Mutaţii — şi una care m-a prins

| mutaţie | rezultat |
|---|---|
| nu mai detaşez managerii vechi | 1 test picat |
| `isConnected` întreabă doar `readyState` | 1 test picat |
| **nu mai golesc referinţa înainte de `connect()`** | **a SUPRAVIEŢUIT** |

A treia a trecut fiindcă fals-soclul meu îşi schimba singur starea la `close()`. **Un zombi adevărat nu face asta** — exact cazul pentru care există apărarea. Am scris testul lipsă, cu un soclu al cărui `close()` nu face nimic. A picat şi pe codul bun — era **bug în testul meu** (constructorul înregistra în clasa de bază, nu în subclasă). Reparat, şi acum mutaţia moare.

Lecţia, iar: **o mutaţie care supravieţuieşte înseamnă că testul nu apăra ce credeam.**
