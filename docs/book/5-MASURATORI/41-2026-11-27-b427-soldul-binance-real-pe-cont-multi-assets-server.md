<!-- generat din docs/BOOK_OF_ALL.md linia 15358 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 💵 2026-11-27 — b427: soldul Binance REAL pe cont Multi-Assets (server)

Operatorul a pus cheile Binance reale („sa probez cu 10 USD") si trecerea pe real pica: `Pre-live checklist uid=1: FAILED [BALANCE]`. Verificat DOAR IN CITIRE, ca zeus, cu aceleasi functii ca aplicatia (fara a afisa cheile): portofelul USDⓈ-M Futures avea **USDC 11,86, USDT lipsa**, iar contul era in modul **Multi-Assets** (`multiAssetsMargin: true`, `availableBalance` 11,86 pe tot contul, `canTrade: true`). `binanceOps.getBalance` cauta doar randul USDT → 0 → refuz.

**Reparat (aprobat de operator: „da, fa sa mearga"):** `getBalance` — daca USDT lipseste sau are disponibil 0, cere `/fapi/v2/account`; daca `multiAssetsMargin === true` si soldul disponibil > 0, intoarce soldul CONTULUI (USD) cu `multiAssets: true`. Fail-closed: fara Multi-Assets sau la eroare → 0, ca inainte. Cu USDT disponibil nu se face a doua cerere. Cele doua citiri directe din `serverAT.js` (verificarea de marja la add-on si reimprospatarea `liveAvailableRef`/`liveBalanceRef` la 60 s — poarta de la DECIZIE) trec acum prin `getBalance`; altfel poarta ar fi blocat intrarile chiar dupa trecerea pe real.

⚠️ Dupa livrare, aceeasi verificare: portofelul Futures era **gol** (toate monedele 0; contul Multi-Assets cu 0 disponibil) — banii mutati intre timp (Spot/Funding). Trebuie transferati inapoi in USDⓈ-M Futures. Si: setarile de autotrade LIVE sunt size 200 / 5x — cu ~10 USD intrarea e refuzata (marja), iar Binance cere minim 100 USD notional pe BTCUSDT.

Teste: `binanceOps.test.js` (+4: Multi-Assets, non-Multi-Assets, eroare, USDT prezent). Server verde.
