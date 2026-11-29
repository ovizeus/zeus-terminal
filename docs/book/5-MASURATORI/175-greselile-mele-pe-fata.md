<!-- generat din docs/BOOK_OF_ALL.md linia 14195 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Greşelile mele, pe faţă

- **Banul din 8–9 nov l-am pus pe seama celor patru reload-uri ale mele.** Nu am verificat atunci hostul. Verificat apoi pe toate cele şase zile de `pm2-error*.log` (6–11 nov): 41 de răspunsuri de limită, **toate de la testnet**, inclusiv în 8–9 nov. Outage-ul de cinci ore de atunci a fost acelaşi defect, nu reload-urile. Regula „fără reload-uri rapide" rămâne bună, dar vina pusă atunci pe ea n-a avut dovadă. (Liniile `[BINANCE_RATE]` sunt în `pm2-error`, nu în `pm2-out` — prima mea numărătoare pe `pm2-out` a ieşit goală din cauza asta.)
- Am scris „sursa necunoscută" şi am construit un martor înainte să citesc linia `[BINANCE_RATE]` care spunea hostul. Am căutat în nginx, cron, proxy şi DNS înaintea logului propriu.
- Recitirea familiei am pus-o întâi în acelaşi `try` cu jurnalul de tranziţie; o excepţie acolo ar fi oprit jurnalizarea banului. Prinsă de suita completă (2 teste roşii), izolată.
- Am lansat suita cu `&` într-o comandă de fundal şi am primit „terminat" de la lansator, nu de la suită.
