<!-- generat din docs/BOOK_OF_ALL.md linia 14126 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Bucla de banuri — DESCHISĂ, sursa necunoscută

Pe 11 nov: **8 banuri într-o zi**, fiecare pornind la 1–15 minute după expirarea precedentului, cu durate de până la 4,6 h. Proces neatins de 2 zile — deci nu reload-urile.

Ce am **exclus**, cu dovadă:
- traficul clienţilor — nginx: 1.106 cereri în 52 de minute înaintea banului de la 18:00, din care 80 klines;
- alt proces / cron — singurul cron pe minut (`health-watchdog.js`) nu atinge Binance; `/root/zeus-terminal` e symlink spre `/opt/zeus-terminal`;
- proxy / tunel — niciunul.

Ce **nu ştiu**:
- cine din procesul zeus cere — telemetria pe surse e doar în memorie, în spatele sesiunii de admin;
- de ce Binance numeşte în toate cele 51 de mesaje `15.158.242.101/.104`, când IP-ul nostru public e `178.104.64.124`. Observaţie, nu concluzie.
