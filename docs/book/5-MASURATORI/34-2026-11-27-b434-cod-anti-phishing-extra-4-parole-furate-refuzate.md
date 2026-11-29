<!-- generat din docs/BOOK_OF_ALL.md linia 15463 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🎣 2026-11-27 — b434: cod anti-phishing (extra 4) + parole furate refuzate (extra 6)
- **Anti-phishing** (migrarea **436** `users.anti_phishing`): cuvantul ales in Settings › Security apare primul in FIECARE email Zeus — si in cele de cont (`sendAccountEmail` → `withAntiPhishing`), si in cele cu cod de login (`_sendCode`). Doar litere/cifre/spatiu/liniuta, 3–20 (nimic ce ar intra ca HTML). Rute `GET/POST /auth/security/anti-phishing`, audit `ANTI_PHISHING_SET/CLEARED`.
- **Parole furate** (`services/pwnedPasswords.js`): la inscriere, schimbare si resetare, parola e verificata in Have I Been Pwned prin k-anonymity — pleaca DOAR primele 5 caractere ale SHA-1, cu `Add-Padding`. Serviciul cazut/lent (3 s) → nu blocam pe nimeni. Verificat live: „password" → furata, una aleatoare → nu.
- Din lista de extrase ramane doar **7 (Authenticated Origin Pulls)** — cere comutatorul din Cloudflare, cu operatorul.
