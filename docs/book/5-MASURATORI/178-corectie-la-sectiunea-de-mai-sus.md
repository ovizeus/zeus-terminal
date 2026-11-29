<!-- generat din docs/BOOK_OF_ALL.md linia 14158 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Corecţie la secţiunea de mai sus

Acolo scrie „sursa necunoscută". Nu mai e. Linia care a rezolvat-o era în log de la început:

```
[BINANCE_RATE] HTTP 418 from testnet.binancefuture.com/fapi/v2/positionRisk src=signer usedWeight=0/6000
```

**41 din 41** de răspunsuri 418/429 din 10–11 nov vin de la `testnet.binancefuture.com`. **Zero** de la `fapi.binance.com`. 39 dintre ele cu `usedWeight=0`. IP-ul numit în mesaj (`15.158.242.101/.104`) nu e al nostru (`178.104.64.124`) — testnet-ul numără pe o adresă care nu ne aparţine, deci banul nu depinde de ce cerem noi.
