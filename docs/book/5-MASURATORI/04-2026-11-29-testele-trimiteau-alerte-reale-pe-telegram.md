<!-- generat din docs/BOOK_OF_ALL.md linia 15694 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🔕 2026-11-29 — testele trimiteau alerte reale pe Telegram

„EXCHANGE CB OPENED" x6 pe telefonul operatorului = `exchange-circuit-breaker.test.js` (Jest incarca .env cu botul global). Reparat in `jest.setupAfterEnv.js`: TELEGRAM_* si SMTP_* goale in teste. Test `no-real-alerts-from-tests.test.js`. Suita server 11.312 verzi. Fara repornire (doar teste). **Regula:** sub teste nu exista cale de iesire.
