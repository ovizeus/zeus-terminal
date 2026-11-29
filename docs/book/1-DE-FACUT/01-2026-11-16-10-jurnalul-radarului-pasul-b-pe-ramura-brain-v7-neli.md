<!-- generat din docs/BOOK_OF_ALL.md linia 14955 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 📒 2026-11-16 (10) — Jurnalul RADARULUI (pasul B) — pe ramura `brain-v7`, nelivrat

Cerut (cu specificatia lipita, pasii A si B + 4 reguli). Pasul A raspuns cu fisier + linie; regulile hotarate de operator: **jurnalul e al radarului** — doar monedele radarului (principala + satelitii), doar mediul activ, fiecare cu eticheta lui; DOGE @0,05912 nu apare (in afara radarului). Backup: tag `pre-brain-journal` (= `0ac5f4f8`).

- **Satelitii = lista FIXA** (`brain/brainPrefs.ts`, in `zeus.brain.ui`): implicit SOL + ETH, maximum 3, fiecare in coltul lui (`slot`); scorul si directia din `MSCAN.data[sym]`. Editor in creier („RADAR COINS": ✕ / „+ satellite").
- **Apartenenta la intrare** (`brainRecorder`): o intrare se prinde doar pe monedele radarului de atunci; inregistrarea primeste `env` (DEMO/TESTNET/REAL, nu doar „demo/live"), `radarCoin`, `radarCoins`, `onMain`, modul radarului, regimul, profilul, Focus, portile, ML. Poza si replay-ul DOAR pentru moneda de pe chart cu aplicatia vizibila; altfel `noSnapReason` („other symbol on screen (BTC)" / „app closed at entry") — niciodata alta moneda in poza.
- **Jurnalul** (`brain/brainJournal.ts`, pur): istoricul de pe server (`/api/journal?limit=500`, fara ENTRY_FAILED) + inregistrarile creierului (prin seq) + pozitiile deschise. Mediul randului din `env` (demo vechi fara env = DEMO; live vechi fara env = exclus, nu ghicit). Deschise sus cu PnL viu (pnl/size), inchise dupa. Fara date de creier: „added from history" / „app closed at entry".
- **Interfata**: eticheta mediului pe fiecare rand, cipuri Demo/Testnet/Real (urmeaza mediul activ), fereastra de detalii (toate valorile reale sau „—", pret de iesire „calc", scorul cockpit SI scorul serverului, portile la intrare, mini-radar cu cele 12 axe), cardul de share cu eticheta mediului MARE (obligatorie) si logo-ul ZT fara poza, psych / déjà vu / sablon filtrate pe mediu si doar cu date de creier („N trades without brain data not counted").
- **Server**: `/api/journal` intoarce si `serverScore` (`confluenceScore` la intrare) — necesita repornire la livrare.
- Gasit pe drum: fereastra de detalii nu se deschidea (cautarea `$` nu includea fereastra) — prins pe captura, reparat, test.

Teste: client 2.260, server 10.880 (in worktree, cu `.env` legat). Capturi la 390 px pe istoricul REAL al contului 1 (200 de randuri, 103 DEMO pe monedele radarului).

### 🚀 b389 LIVRAT (2026-11-16 18:11) — jurnalul radarului
Ramura `brain-v7` unita in `main` (fast-forward la `940e3ffb`), versiunea 1.7.363 / b389, aplicatia construita, serverul repornit O DATA (`sudo -u zeus pm2 reload zeus`). La pornire serverul a reincarcat un ban Binance **TESTNET** pus la 12:52, valabil pana la 20:48 — **anterior livrarii, nu cauzat de ea**. Gresit la mine: verificarea dinainte de repornire am rulat-o pe `pm2` al lui root (gol) — **pm2-ul Zeus e al utilizatorului `zeus`**; verificarea corecta e `sudo -u zeus pm2 logs zeus`.
