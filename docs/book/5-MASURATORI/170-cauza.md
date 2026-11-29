<!-- generat din docs/BOOK_OF_ALL.md linia 14293 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Cauza

`marketFeed.subscribe`, garda scrisă de mine pe 9 nov:

```js
if (!d.seed) { logger.warn(... 'skipping initial candle fetch' ...); return; }
```

`return` iese din **toată** funcţia. Sare peste istoric, dar şi peste pornirea pollerelor de bare, a pollerului de preţ şi a fluxurilor. Self-heal umple apoi istoricul (`initial: true`), însă acel drum nu setează `price`/`priceTs`. Brain-ul are la `serverBrain.js:997` un `continue` mut pe date vechi → simbolul e sărit, fără niciun rând în log.

Dovezi:
- linia `[ALT_WS_FEEDS=ON] <SYM>` (pornirea citirii vii): **0** apariţii după reload-ul din 11 nov; **1** (doar BTCUSDT) după cel din 9 nov;
- poziţiile demo de pe BNBUSDT/SOLUSDT (uid 2, 11–15) sunt deschise din 9 nov şi au `updated_at` tot din 9 nov;
- rândul de preţuri de sus gol în capturile operatorului.

Deci din 9 nov, 19:59, pe Binance a trăit doar BTCUSDT; din 11 nov, 21:27, nimic.
