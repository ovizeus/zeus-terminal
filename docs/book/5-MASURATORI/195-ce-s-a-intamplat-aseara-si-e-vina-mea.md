<!-- generat din docs/BOOK_OF_ALL.md linia 13943 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Ce s-a întâmplat aseară — şi e vina mea

Am dat **patru reload-uri în ~90 de minute**. Asta a declanşat exact ce
spune regula ta: rafală de cereri → **Binance a banat IP-ul (HTTP 418)**.

Apoi a urmat un lanţ pe care l-am urmărit pas cu pas:

```
21:16  ban #1          (după al patrulea reload)
22:17  ban expirat     → încălzire 30 min (strike 4)
22:23  ban #2          (rafala de la ieşirea din încălzire)
23:20  încălzire gata  → mod normal
```

**Dar sistemul tot n-a revenit** — şi abia asta e descoperirea importantă.
