<!-- generat din docs/BOOK_OF_ALL.md linia 14168 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Defectul nostru

`binance_rate_state` are un singur rând, `scope='global'`. Singurul scriitor al banului e `binanceSigner._setIpBan`, chemat la orice 418/429 pe o cerere semnată — **indiferent de host**. Poarta din `binanceScheduler.canProceed` citea acel rând pentru orice host Binance. Rezultat: reconcilierea de testnet a uid=1 (la 2 minute) primea 418, iar asta punea în SUPPRESSED şi apoi WARM **datele publice de pe mainnet**: klines, cartea adâncă (BOOK), ticker (rândul de preţuri), radar.

Asta răspunde, cu întârziere, la trei întrebări ale operatorului: de ce nu se încarcă BOOK-ul, de ce lipsesc preţurile de sus, de unde e mesajul „Market data throttled".
