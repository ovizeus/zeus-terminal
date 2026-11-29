<!-- generat din docs/BOOK_OF_ALL.md linia 14174 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Reparaţia

Banul îşi ţine minte **familia de host** (`testnet` / `mainnet`) şi se aplică doar ei.

- `binanceRateState.js` — `hostFamily()`, `tagReason()`, `banFamilyOf()`, `banAppliesTo()`; `recordBan` şi `abortWarmResume` primesc `family`. Familia călătoreşte ca etichetă la începutul lui `ban_reason` (`[family:testnet] …`) — **fără migraţie de schemă**; `ban_reason` supravieţuieşte ferestrei WARM.
- `binanceScheduler.js` — dacă starea nu se aplică hostului cererii, modul e NORMAL pentru acea cerere.
- `binanceSigner.js` — `_isIpBannedFor(baseUrl)`; `_setIpBan` primeşte hostul; familia se reciteşte din bază într-un `try` propriu.
- `klineSelfHeal.shouldSeedAtBoot` — un ban de testnet nu mai lasă istoricul de mainnet neîncărcat la pornire.

**Regulile de siguranţă** (fiecare cu mutant omorât):
- ban fără etichetă (vechi sau scriitor necunoscut) → se aplică tuturor, ca înainte;
- cerere cu host necunoscut → rămâne oprită;
- două familii active deodată → ban pentru toţi; un ban existent nu se îngustează niciodată;
- recitirea familiei pică → „toţi", nu o valoare ghicită.
