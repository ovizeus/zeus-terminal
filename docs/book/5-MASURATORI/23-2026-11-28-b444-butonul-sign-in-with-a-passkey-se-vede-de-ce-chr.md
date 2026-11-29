<!-- generat din docs/BOOK_OF_ALL.md linia 15563 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🔑 2026-11-28 — b444: Butonul „Sign in with a passkey" se vede + de ce Chrome „Desktop site" sta pe verificarea Cloudflare

**Raport operator (2 poze de pe telefon):** (1) in Chrome cu „Versiune pentru desktop" pagina ramane pe „Efectuarea verificarii de securitate / Se verifica..." (Cloudflare); (2) in Brave, butonul „Sign in with a passkey" abia se vede.

**(2) Reparat:** butonul avea `class="main-btn"` (text `#080c14`, gandit pentru fundalul cu gradient) si stil inline `background:transparent; border:1px solid currentColor` → text inchis pe fundal inchis, iar rama lua aceeasi culoare inchisa. Acum clasa `passkey-btn` (text + rama turcoaz `#00d4aa`, hover cu fundal usor) in AMBELE pagini: `public/login.html` si `client/src/components/auth/LoginPage.tsx` + `login.css`. Test nou `tests/unit/passkeyButtonVisible.test.js` (pica fara reparatie, verificat cu git stash).

**(1) Nu e din codul nostru:** pagina e provocarea Cloudflare (regula de login + Bot Fight Mode); serverul nostru nu o vede. Cu „Desktop site", Chrome pe Android trimite un User-Agent de desktop, dar celelalte semnale (Client Hints, ecran tactil) spun Android — nepotrivirea face ca verificarea sa nu treaca sau sa se repete. Site-ul e facut pentru telefon, deci modul desktop nu e necesar. Daca ramane blocat si in modul normal: sterge cookie-urile pentru zeus-terminal.com. Se rezolva de la sine cand inlocuim regula Cloudflare de login cu Turnstile (asteapta cheile operatorului).

Tag pre-b444 / post-b444.
