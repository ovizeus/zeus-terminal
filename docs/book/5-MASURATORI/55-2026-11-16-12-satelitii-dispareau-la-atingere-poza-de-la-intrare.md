<!-- generat din docs/BOOK_OF_ALL.md linia 14975 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🛰️ 2026-11-16 (12) — Satelitii dispareau la atingere + poza de la intrare neclara (doar client)
Raportat cu capturi: atingi SOL → BTC dispare de pe radar; poza din jurnal „nu se vede bine".
- **Satelitii — cauza mea (pasul B):** lista fixa tinea DOAR satelitii (SOL, ETH) si scadea principala; cand SOL devenea principala, BTC nu era nicaieri. Acum lista contine si principala (`coins`, implicit BTC, SOL, ETH); satelitii = lista fara principala, in ordinea ei → atingi SOL, BTC ii ia coltul. Preferinta de ieri (`sats`) se migreaza cu BTC in fata. Editorul RADAR COINS lucreaza pe aceeasi lista.
- **Poza:** era o copie de 240 × 240 a canvas-ului, intinsa pe ecran. Acum cadrul e REDESENAT la 2160 × 2160 de un al doilea desenator cu starea copiata, pe fond opac, WebP 0,95 (JPEG daca lipseste); canvas-urile mari se elibereaza imediat. Fereastra de detalii e opaca (pagina se vedea prin ea). Pozele vechi raman cum au fost facute; doar intrarile noi sunt clare.
Backup: tag `pre-sats-snap`. Teste noi: `brainPrefs.test.ts` (4).
