<!-- generat din docs/BOOK_OF_ALL.md linia 15231 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## ↩️ 2026-11-22 — b418: REVENIRE la scroll-ul de dinainte (anulat b417)

Operatorul: „ai facut ceva si nu mai merge scroll-ul ca inainte, revino cum era". Anulat integral b417 (regula `html > body { height: auto }` din `app.css`, testul `documentScroller.test.ts`, iar `window.scrollTo(0, 0)` a revenit in `closePageView`). Fisierul CSS construit a revenit IDENTIC cu cel de dinainte (acelasi hash, `index-D8T_OrGe.css`).

De ce s-a stricat: pe telefon (Android WebView) aplicatia deruleaza de la inceput in `<body>`. Chrome trateaza un `<body>` cat ecranul ca „root scroller" implicit, iar tot ce se simte la derulare (inertia, marginile, pull-to-refresh, gesturile pe charturi reglate pe 16 nov) era acordat pe asta. Mutarea derularii pe document a schimbat felul in care se simte, desi pe desktop masuratorile aratau corect. ⚠️ Lectie: o schimbare a ELEMENTULUI care deruleaza nu se poate verifica in Chrome headless pe desktop; nu se livreaza fara proba pe telefon. Negrul de jos ramane deschis; urmatoarea incercare trebuie sa NU schimbe cine deruleaza.
