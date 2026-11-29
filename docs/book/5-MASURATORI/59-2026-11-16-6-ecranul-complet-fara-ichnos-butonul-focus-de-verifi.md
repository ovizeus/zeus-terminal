<!-- generat din docs/BOOK_OF_ALL.md linia 14931 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🖥️ 2026-11-16 (6) — Ecranul complet fara ICHNOS; butonul Focus de verificat

Cerut: „la maximizare sa fie doar chartul si indicatorii, fara ICHNOS — cu el chartul se vede mic". `#csec.fsm #ichnosPanel { display: none !important }`: inaltimea chartului in ecran complet se calculeaza scazand panourile VIZIBILE (`measureOccupiedHeight`), deci spatiul revine chartului; la iesire ICHNOS reapare.

Raportat in acelasi mesaj: butonul Focus al creierului „nu mai apare deloc" si cu Focus pe off nu se vede unda radarului. Randat cu AMBELE foi de stil in ordinea aplicatiei si in containerul real (`.znc-left`): butoanele apar, unda se vede. Nicio regula nu le ascunde. Pista pentru unda: cu „Elimina animatiile" (accesibilitate Android) browserul cere `prefers-reduced-motion`, iar creierul opreste baleiajul (spec 8). Pentru butonul disparut — cerut o poza.
