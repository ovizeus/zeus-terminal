<!-- generat din docs/BOOK_OF_ALL.md linia 12155 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Cauza, exact

Telefonul îngheaţă WebView-ul. Conexiunea moare — serverul o închide după timeout — dar clientul îngheţat **nu primeşte niciodată cadrul de închidere**. La revenire, browserul raportează în continuare `readyState === OPEN`. De acolo, trei consecinţe:

| | |
|---|---|
| reconectarea era doar pe `onclose` | `onclose` nu se declanşează → **nimic nu se reconectează** |
| `isConnected()` = `readyState === OPEN` | întoarce `true` → **beculeţul verde pe un soclu mort** |
| `connect()` începe cu `if (_ws && readyState <= OPEN) return` | **o reconectare naivă la revenire n-ar fi făcut nimic** |

Ultima e cea care contează: reparaţia evidentă — „cheamă `connect()` când revii" — **ar fi fost cod mort.**
