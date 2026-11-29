<!-- generat din docs/BOOK_OF_ALL.md linia 14937 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 📡 2026-11-16 (7) — Focus verificat; unda radarului facuta „ca la armata"

Operatorul (prin Claude de pe telefon): butoanele exista, dar Focus „nu face nimic". Verificat in cod si cu poze la 390 px, inainte/dupa tap: butonul schimba ACEEASI variabila pe care o citeste bucla de desen la fiecare cadru (`UI.focus` → `env.focus`), eticheta si straturile se schimba pe loc, `localStorage` se citeste o data si se scrie doar la tap. Focus OFF arata unda, sinapsele, membrana lenta si particulele; sub reduce-motion raman sinapsele si membrana (doar unda, particulele si tremurul respecta setarea). De ce parea ca nu face nimic: pe ecran <600 px porneste ON; unda era o fasie ingusta de 14% opacitate, abia vizibila; sinapsele cer doua axe NEVECINE peste 60%; membrana lenta se suprapune cu forma pe piata calma.

Cerut apoi: „ca un radar de armata in spate". Unda e acum o dara de ~72° care se stinge in urma, pe tot discul pana la armura, cu o linie stralucitoare in fata (aliniata cu aprinderea etichetelor). Doar desen (`brainRender.ts`).
