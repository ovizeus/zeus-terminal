<!-- generat din docs/BOOK_OF_ALL.md linia 15486 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🚪 2026-11-28 — b436: Close sign-ups cere confirmare

Butonul din Admin › Users (Close sign-ups / Open sign-ups, comutatorul `registration_open`) schimba inscrierile dintr-o singura atingere. Acum deschide o fereastra de confirmare: „Close sign-ups?" cu Close (rosu) / Cancel, si „Open sign-ups?" cu Open / Cancel. Cancel nu trimite nimic. Ruta de pe server ramane doar pentru Super Admin si e trecuta in audit (`ADMIN_REGISTRATION_TOGGLE`). Teste: signupControls (5), client 2401 verzi, typecheck curat. Commit 36ce2d6a, tag post-b436.

### 🌙 De facut IMPREUNA, seara de 28 nov
1. Admin separat: DNS `admin` CNAME proxied + Zero Trust Access doar pe emailul operatorului → apoi `ADMIN_HOST` in .env + reload.
2. Authenticated Origin Pulls: comutatorul din Cloudflare → `sudo scripts/origin-pulls.sh enable`.
3. Turnstile: cheile Site Key + Secret.
4. ~~Passkey~~ — LIVRAT b437.
5. SSH hardening: doar cu operatorul de fata.
6. Operatorul singur: 2FA + cod anti-phishing in Settings › Security.
