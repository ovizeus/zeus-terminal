<!-- generat din docs/BOOK_OF_ALL.md linia 12117 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Mecanismul, exact

Sunt **21 de pollere** (7 simboluri × 3 timeframe-uri), fiecare scris de **946 ori** într-o zi. Tiparul în log e regulat, nu haotic: **exact 41 de linii, la fiecare 2 minute**.

Cauza: întrerupătorul se deschide pe cheia `exchange:endpoint`. **Toate cele 21 de pollere împart acelaşi endpoint de klines.** Deci:

> **Un singur eşec real în amonte orbeşte simultan toate cele 21 de pollere, iar fiecare îşi scrie propria linie, la fiecare ciclu de interogare.**

Un eveniment devine 21 de linii, repetat până se închide întrerupătorul.
