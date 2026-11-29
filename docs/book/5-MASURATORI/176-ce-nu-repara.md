<!-- generat din docs/BOOK_OF_ALL.md linia 14189 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Ce NU repară

- Testnet-ul va continua să ne baneze; reconcilierea de testnet a uid=1 va fi oprită în acele ferestre. Asta e corect.
- Banul activ la momentul livrării e scris **fără etichetă**, deci se aplică tuturor până expiră (22:37 UTC). Baza vie nu se editează din consolă (R-OP-13).
- Un 418 **public** de pe mainnet nu trecea nici înainte prin `rateState` (doar prin `rateLimiter`/circuit). Neschimbat.
