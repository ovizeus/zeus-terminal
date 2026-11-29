<!-- generat din docs/BOOK_OF_ALL.md linia 15620 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## ✅ 2026-11-28 22:52 UTC — „Forgot password" merge; regula Cloudflare „Block Forgot" oprita

Cu regula pornita cererea nu ajungea la server („Connection error" in pagina). Operatorul a oprit-o (nu stearsa): `POST /auth/forgot-password/request` 200, cod trimis. Resetarea are pe server Turnstile, limita pe IP si pe cont, nginx 10/min.
**Urmeaza:** oprita si „Login Register Protect", apoi proba de login. Bot Fight Mode ramane.
