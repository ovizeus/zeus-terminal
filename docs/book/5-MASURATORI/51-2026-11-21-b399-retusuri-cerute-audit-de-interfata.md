<!-- generat din docs/BOOK_OF_ALL.md linia 15037 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🧰 2026-11-21 — b399: retusuri cerute + audit de interfata
Cerut (cu capturi, lucru autonom peste noapte): stari, replay, share, bara telefonului, ICHNOS, apoi audit „panouri care se contrazic / date reale". Backup: tag `pre-retus-1121`.
- **Starile**: masurat pe **83.687 de cadre reale**: diferenta lentile rapida↔lenta are mediana 0,002, p99 0,028 — pragul NERVOUS 0,18 (gandit pentru 60 cadre/s) nu era atins NICIODATA. Nou: `NERVOUS_DIV = 0,013` (p95). CONFUSED cerea ML (inexistent) → acum, fara ML, **voturi egale bull == bear ≥ 2** (0,8% din cadre). Aceleasi reguli in `brainDerived` si pe server (`preMoodOf`); starile salvate inainte recalculate o data (`moodV: 2`). Fiecare stare cu culoarea ei pe forma.
- **Replay**: maxim **30 s** pe ecran (`REPLAY_MAX_S`), viteza reala in eticheta (x4 … x80).
- **Share**: WhatsApp / Telegram / Facebook / X / Discord / More / Save. Pe web o imagine nu intra direct in aplicatii prin link ⇒ cardul se urca (`POST /api/brain/share`, WebP, ≤ 700 KB, tip verificat dupa octeti, 30/ora/cont) si se trimite linkul public `/s/<id>` (pre-auth, pagina cu og:image ⇒ imaginea apare in conversatie); fisierele > 30 zile se sterg. „More" = meniul de partajare cu fisierul insusi.
- **Bara telefonului**: chart pe tot ecranul (`#csec.fsm`), ferestrele creierului (detalii, toate tranzactiile) si `.cmd/.dlog-overlay` respecta `env(safe-area-inset-top)` (antetul o facea deja).
- **ICHNOS**: pornit MEREU la toate conturile (`ensureIchnos` in bucla de indicatori; o setare veche „oprit" nu-l mai stinge), scos din ambele liste de indicatori, **rotita ⚙ in titlu** cu setari reale: ce arata celula (vandut×cumparat / delta / total), raport dezechilibru, randuri stivuite, prag ordine mari, celule grele, inaltime panou, latime coloana, inaltime rand, Σ/Δ, POC, benzi, linii mari, reset. Salvate ca IND_SETTINGS (telefon + cont).
- **Audit — gasit si reparat:**
  1. **PnL 0 la pozitiile autotrade**: `renderDemoPositions` actualiza doar pozitiile MANUALE; jurnalul creierului, radarul si „ACTIVE POSITION" aratau +$0.00 cu pretul miscat. `livePnlOf(pos)` comun (bursa: PnL-ul bursei).
  2. **MOMENTUM HEATMAP verde 82–88 la toate monedele care scadeau 4–7%**: culoarea venea din directia scanerului, CONTRARIAN pe RSI (supravandut → „bull"). Acum fundal + cifra = schimbarea REALA 24h; scorul scanerului dedesubt, numit ca atare (logica scanerului neatinsa — o foloseste decizia).
  3. **Tabelul sesiunilor „YEAR/MONTH/WEEK"** calcula din lumanarile chartului (cateva zile): an = luna. Acum lumanari proprii de 1h (≈41 zile) si coloane **30D / 7D / 24H**.
  4. **Fear & Greed „Week: —"** scris de mana (serverul cerea 2 zile) → 8 zile, valoarea de acum 7 zile.
  5. **Patru „scoruri" care pareau sa se contrazica**: confluenta (CONF / Confluence / scan log) vs scorul de INTRARE (AUTO-TRADE, chitanta) → etichete „Conf" / „Entry score".
  6. **„TRADING" langa „AUTO WAIT"**: cu pozitie deschisa motivul devine „NEXT ENTRY WAIT".
  7. **Regimul din detaliile unei inregistrari de server** vine din motorul serverului → „Regime (server)".
  8. Text in romana in UI („7 SIMBOLURI") → engleza; banda moarta „ZeuS Terminal loading..." (fara scriitor) scoasa.

### 🧪 b400 (2026-11-21) — corectie la mine: NERVOUS fals la tranzactiile refacute
Dupa b399 distributia starii dinainte de intrare arata **NERVOUS 451 (36%)** — toate la tranzactiile REFACUTE (live: 1 din 81). `lensesOf` de pe server presupunea o secunda intre cadre; la cele refacute sunt 30 s, deci lentilele ramaneau in urma si „se contraziceau" artificial. Acum pasul foloseste timpul real dintre cadre (ca aplicatia, `framesToStates`). Recalculate o data (`moodV: 3`). Distributia reala: ALERT 759, HESITANT 287, CALM 213, CONFUSED 2, NERVOUS 1 — inainte de intrare creierul e aproape mereu ALERT/HESITANT (intra cand confluenta e langa prag). Pe radarul live NERVOUS si CONFUSED apar cat piata o cere (~5% / ~1% din timp). Si: eticheta portilor din AUTO-TRADE „Gates (safety + context)" (radarul arata doar siguranta).

### 🔎 b401 v1.7.375 (2026-11-21) — Quant Monitor fara date inventate (server + client, reload facut)
Cautarea de date false prin toata interfata (`Math.random` + campuri citite fara scriitor, regula R-C-15):
- **`[ SPEED ]` era ALEATOR** (`Math.random`) → acum **FEED LAG** = intarzierea reala a fluxului Binance (timpul evenimentului `E` fata de ceas, medie glisanta); „—" fara date.
- **ARES isi alegea tinta la intamplare** (0,3–0,7%) → acum jumatate din ATR-ul real (intre 0,2% si 1%).
- **Etichetele scrise de mana „BTCUSDT only" / „BTC:"** (27 de locuri) → moneda din chart.
- **24h LIQUIDATIONS** scria „estimated from OI drops" si arata **$0 mereu** (campurile n-aveau scriitor) → acum lichidarile MASURATE pe 24h (Bybit, OKX, Gate) din aceeasi cerere ca cadranul LIQ; `liqStore.stats` intoarce si `longUsd`/`shortUsd`. Viu: BTC $161,8M (long $143,6M / short $18,2M, 15.465 evenimente). Fara istoric: „—", nu $0.
- **Alte 26 de campuri moarte**, cu implicite inventate (AI CONF 50%, SIGNAL 0%, „RANGING", NORMAL ×1.0, MAGNET „$0.00 ()", MAG BIAS mereu BELOW, ACT mereu HOLD, OI 1h 0, funding plat, EMA cross 0). Le-am legat in `_syncQmVars` de sursele reale: `BM.regimeEngine`, `BM.phaseFilter`, `BM.confluenceScore`, semnalele, lumanarile, `S.magnets`, cartea de ordine si istoricul propriu al monitorului (pret 20 min, OI 70 min, funding 2 h).
- **TREND MATRIX desena „▼ DN" pe toate 3 + „ALL BEARISH" FALS** (0 → DN) → acum pretul fata de media pe 1/5/15 minute; cat nu are istoric arata „—".
- **Ramase moarte, cinstit**: `TrapHist`/`TrapRate` (istoric de capcane neimplementat; arata „─" si lista goala, nu inventeaza), `StopTs`, `AriaWaiting`.
Teste: client 2.296 verzi (+7 noi: `bridges1121`, `feedLagHonesty`), server 4 shard-uri verzi (+1 `liq-store` long/short).

### 🧩 b402 v1.7.376 (2026-11-21) — ultimele randuri moarte din Quant Monitor + culorile starilor (client, fara reload)
- **SIGNAL ACCURACY LOG** („30s outcome check") n-avea scriitor → fiecare trecere HOLD→BUY/SELL a randului ACT se noteaza cu pretul si se verifica dupa 30 s (HIT/MISS). Ultimele 50.
- **Trap rate (ARIA)** → din capcanele MMTRAP reale: confirmata daca dupa 30 s pretul a mers in sensul intoarcerii. Fara verificari: „─".
- **STOP** arata acum de cand (`_qmStopTs` din `flow.ts`). **ARIA** spune „waiting close" in primele 20% ale lumanarii (inainte era mereu fals).
- **Contradictie gasita la puntea din b401:** RegimeEngine produce TREND_UP/TREND_DOWN/RANGE/EXPANSION/CHAOS/LIQUIDATION_EVENT, iar monitorul colora doar TRENDING/RANGING/VOLATILE → valori reale fara culoare. Completate. **Bifa ✓/✗ de la PF PHASE** era scrisa de mana (✗ doar la SQUEEZE/VOLATILE) → acum verdictul real `phaseFilter.allow`; PF RISK BLOCKED = rosu.
- **Culorile starilor:** masurate perceptual (ΔE CIELAB): minim 25,4 (NERVOUS/HESITANT), restul 44–134 → toate se deosebesc; designul neschimbat. Test `moodColours` fixeaza regula (≥ 20). In capturile din ultimele 7 zile apar toate 5: ALERT 822, HESITANT 287, CALM 253, CONFUSED 2, NERVOUS 1. Cele 2 capturi fara stare (cont 2, 20 nov 17:18/17:46) au intrat in timpul primei livrari a radarului pe server — nu se repeta.
- **Baleiaj pe toata aplicatia:** `BM.*` si `S._*` (in afara monitorului) — niciun camp citit fara scriitor. `Math.random` ramas: doar efecte vizuale, esantionare si unealta de dezvoltator.
Teste: client 2.300 verzi.

### 📲 b403 v1.7.377 (2026-11-21) — share in aplicatia INSTALATA + bara de sus (client, fara reload)
- **Gasit:** `ReferralPanel` spunea deja ca WebView-ul APK **nu poate** `navigator.share` / `<a download>` si folosea pluginul nativ `ZeusShare` (din 25 iunie, inregistrat in `MainActivity`). Cardul nou din jurnalul creierului (b399) folosea exact caile care nu merg in APK: **Save** si **More** ar fi esuat pe telefon; WhatsApp/Telegram/X/Facebook deschideau intai o fereastra goala (truc anti pop-up din browser) — incert in WebView. Acum, in APK: Save = `ZeusShare.saveImage` (galerie), More = `ZeusShare.shareImage` (foaia Android), retelele = `window.open` direct cu linkul (ca la referral, care merge). In browser nimic schimbat.
- **Bara de sus:** cautate toate straturile `position: fixed` pe tot ecranul fara safe-area (20). Fundalurile cu fereastra centrata sunt ok (`.modal` = 85vh centrat → 7,5% liber sus). Ramasese **sertarul din Admin** (`.zac-drawer`, `top: 0`, antetul cu × sub ceas) → reparat. Test `safeAreaTop` pe imagine, detalii, chart, Admin, sertar.
- **De ce ar trebui sa mearga pe telefon:** antetul aplicatiei foloseste acelasi `env(safe-area-inset-top)` si la operator sta corect → WebView-ul lui raporteaza valoarea. APK: targetSdk 35 (Android 15, desenat obligatoriu sub bara).
- **Culori pe radar, verificate RANDAT:** radarul desenat in Chrome fara ecran (harness esbuild cu `Derived` + `BrainRenderer` reale), pixelii luminati mediati: CALM (128,185,214), ALERT (227,244,111), HESITANT (253,180,76), NERVOUS (252,161,111), CONFUSED (191,142,253) — fiecare = culoarea starii lui.
Teste: client 2.305 verzi.

### 🧮 b404 v1.7.378 (2026-11-21) — inca 5 buguri de date in Quant Monitor (client, fara reload)
- **FEAR & GREED blocat pe „50 NEUTRAL" mereu.** `calcFearGreed` scadea `S.ls` ca numar, dar e `{l, s}` → NaN → afisajul cadea pe `|| 50`. Acelasi bug fusese reparat candva in `liqMap.ts`, nu si aici. Plus `|| 50` facea si un 0 real (frica extrema) „50" → `??`.
- **WHALE DETECTOR:** pragul era 3 UNITATI din moneda curenta (BTC ≈ $255K, ETH ≈ $5K, SOL ≈ $500 → pe altcoin aproape orice ordin era „balena"), iar deduplicarea cu „$1" le contopea la monedele ieftine. Acum $250K pe orice moneda, deduplicare relativa, randul arata si valoarea in dolari.
- **WALLET SIZE TRACKER:** portofelul e in BTC, dar se evalua cu pretul monedei din chart (BTC × pret ETH). Acum pretul BTC (chart / `allPrices` / `wlPrices`); ATR$ doar pe chartul BTC. Si eticheta: inlocuirea mea in masa din b401 pusese aici moneda din chart — corectat la BTC; la fel **BTC.D** (dominanta) devenise „ETH.D".
- **SESSION P&L („auto-tracked from AI signals")** n-avea scriitor → 0 tranzactii, Kelly 0. Acum urmareste pe hartie semnalele ACT (procent, nu bani; tranzactiile reale raman in AUTO-TRADE).
- **Garda noua `noNaN`:** un ciclu complet al motoarelor pe o stare cu FORMELE reale (ls obiect, carte {p,q}, lumanari Zeus) → niciun camp `_qm*` NaN. Ar fi prins bug-ul Fear & Greed.
- Verificat consecvent intre panouri: funding (aceeasi sursa `S.fr`, ×100 peste tot), raport long/short, win rate AUTO-TRADE (statisticile serverului pe mod).
Teste: client 2.311 verzi.

### 📡 b405 v1.7.379 (2026-11-21) — audit pe Brain cockpit, Market Radar, Admin (server + client, reload facut)
- **Market Radar nu mai arata NICIO lichidare.** Bulele liqLong/liqShort veneau DOAR din Binance `!forceOrder` (`liquidationFeed.js`); masurat din server: conexiune deschisa, **0 cadre in 40 s** (reteaua datacenterului blocheaza fluxul futures Binance; jurnalul LIQ-FEED o spune de luni). In acelasi timp LIQ / Quant Monitor aratau $161,8M pe BTC din Bybit / OKX / Gate. Acum `liqFeedAggregator._emitLiq` trimite si in radar (`ingestAggregated`: prag $100K, deduplicare 30 s pe moneda+parte, bursa in `source`). Binance ramane pe calea lui (nu se dubleaza cand reteaua se deblocheaza). Test `radarLiqIngest`.
- **Admin → clasament contrazicea AUTO-TRADE.** Win rate = castiguri / TOATE; AUTO-TRADE (serverAT) = castiguri / (castiguri + pierderi). Masurat pe `at_closed` dupa filtrul de zgomot al clasamentului: DEMO 41,6% = 41,6%, dar **TESTNET 35,5% fata de 41,8%** — 46 de inchideri cu PnL 0, din care **21 HIT_SL** (un stop atins nu da 0 → PnL neinregistrat). Aliniat la definitia AUTO-TRADE. (De retinut: 2.036 din 4.726 de randuri `at_closed` au PnL 0 — aproape toate ENTRY_FAILED / RESET, deja filtrate.)
- **Corectie la mine (b404):** Fear & Greed din Quant Monitor folosea si `S.rsi` ca numar, dar e `{tf: valoare}` → tot NaN. Testele mele foloseau `rsi: 58`, o forma care nu exista in aplicatie, de-aia n-au prins. Acum puntea `_qmRsi` (RSI 5m), iar testele (`fearGreedLs`, `noNaN`) folosesc forma reala.
- **Brain cockpit:** toate cele 8 campuri din `brainStatsStore.snapshot` au scriitor; OFI (`BR.ofi.blendBuy`) si RSI au surse vii. Implicitele `|| 50` din logica creierului sunt in calea de trading — NEATINSE (cer aprobarea operatorului).
Teste: client 2.311 verzi, server 4 shard-uri verzi (+6 radar, +1 clasament).

### 📰 b416 v1.7.390 (2026-11-21) — MARKET NEWS „blindat": earnings, anunturi Binance, 21 de publicatii, stiri pe moneda (server + client, reload)
Cerut de operator: „uita-te la Market News daca mai poti adauga ceva sa fim blindati".
- **Calendar de rezultate financiare (Nasdaq, JSON public)** pentru actiunile din GLOBAL MARKETS (catalogul tradfi): 14 zile inainte, la 6 h. Mari (NVDA, AAPL, MSFT, AMZN, GOOGL, META, TSLA, AVGO, MSTR, COIN) = High, restul Medium; EPS estimat + anul trecut; ora = 08:00 / 16:05 ora New York (cu ora de vara/iarna, `Intl shortOffset`), marcata APROXIMATIVA → fara alerta „in 15 min". Dupa raport se masoara reactia actiunii. **Capcana:** Nasdaq tine agatata cererea cu antetele generice → `Accept: application/json` + identificator scurt. Fereastra calendarului: 14 zile pentru earnings (Salesforce 2 dec era taiat la 7).
- **Anunturi Binance** (listari cat. 48, delistari cat. 161): titlu + link oficial + moneda din paranteze masurata pe Gate; **delistarile dau alerta** („Binance delisting"). Oficialele/Binance raman in lista chiar daca sursele cu multe articole le-ar impinge afara din cele 160.
- **+6 surse:** Blockworks, The Defiant, CryptoPotato, U.Today, BeInCrypto, Cointelegraph (reglementare). **Scoase/neadaugate:** CFTC (ecran anti-bot Cloudflare), CoinDesk prin FeedBurner (CoinDesk refuza robotii) — NU se ocolesc. Sursele se numara acum ca **publicatii distincte: 21** (fluxuri: 26).
- **+13 monede etichetate:** BNB, DOGE, ADA, AVAX, LINK, TON, SUI, TRX, DOT, LTC, HYPE, PEPE, SHIB (cuvinte sigure: „chainlink", „toncoin", nu „link"/„ton").
- **Aplicatia:** filtru pe **moneda din grafic** (tab „BTC" etc.); pe caseta **„N new since you looked"** (de la ultima deschidere a panoului, localStorage); subsolul cu toate sursele + Binance + Nasdaq.
- **Pagina de start:** „21 outlets", earnings si listarile Binance mentionate.
Teste: server `newsFeed` 22 (Binance, delistare → alerta, ora earnings vara/iarna, publicatii distincte), client `news`.

### 🎯 2026-11-21 — pagina de start, runda 4: tot inventarul + Teacher + text persuasiv
Operatorul: „e ok … uita-te in tot zeus, nu rata nimic, ca reclama spune tot ce putem face … nu uita de Teacher … fa-le psihologic, ca la carte, sa le lase gura apa".
- **„The Teacher trains while you sleep."** — reluare pe istorie reala, curriculum autonom (alege lunile cel mai putin exersate), autopilot cu tranzactii simulate complete, calibrarea increderii, motorul de motive (de ce a intrat), scor de capabilitate 0–100 + memoria lectiilor (din `client/src/teacher/*`).
- **„Everything, in one terminal."** — cifre NUMARATE din cod: 500+ perechi USDT (527 in lista), **99 indicatori = 32 clasici + 67 originali Zeus** (core/config.ts INDICATORS), 105 piete, 18 surse, 25 de unelte in dock; 6 categorii (Chart, Scanners, Liquidity, Trading, Intelligence, Review & you) cu tot: sesiuni Asia/Londra/NY, benzi VWAP, Time & Sales, desen, tipuri de grafic, BYOI, backtester, radarul top 300, Market Radar, MTF, S/R automat, registrul de semnale, LIQ MAP + feed + predictor long/short, NEREUS ±2,5K, AutoTrade/manual demo-testnet-real, DSL Drive, max-trades, garda de orfani, kill switch, THEIA, ARIA, NOVA, Adaptive, Alien Upgrade Bay, OMEGA cu voce, jurnal, post-mortem, PnL Lab, raport psihologic, alerte app/notificari/Telegram, PIN + amprenta, backup criptat, chat de suport, referral, widget Android.
- **Text persuasiv** (durere → solutie, curiozitate, concret, exclusivitate REALA): „The market is talking. Most traders can't hear it." · „Now you can see it" · „three-second decision you can't take back" · „Stop guessing why it moved" · „Bitcoin doesn't move alone" · „See the hand that moves the price" · „Most AI trading promises magic. Zeus does the opposite" · „Everything a serious trader opens ten tabs for". **Fara promisiuni de profit**; randul „Information, not advice" ramane.
- **Indemn final:** „Zeus is in private beta." + buton „Request an invite" (deruleaza la caseta si apasa butonul EXISTENT `overlayRegisterBtn`; caseta neatinsa).
Logarea si blocul Install — neatinse (diff fata de backup).

### 🤖 2026-11-21 — pagina de start, runda 3: ML si uneltele (radarele raman)
Operatorul: „bun facem asa (cu radarele) … daca mai e ceva de adaugat, ML chestii, baga". Adaugate DOUA sectiuni inainte de randul de incredere, nimic scos:
- **„Learning, with guard rails."** — formulat STRICT dupa ce e adevarat azi (vezi memoriile ML-DSL): exitul ML (protectia de la intrare, repivotare la ~1 s, in limite fixe — `ML_DSL_FULL_CONTROL` aprins); „learns from every exit" cu precizarea ca modelele de invatare STRANG dovezi inainte sa aiba voie sa conduca (bandit-ul `sampleArm` inca n-are apelanti in control); influenta plafonata la 15% si jurnalizata (Ring5); ARIA (tipare pe lumanari reale), NOVA + Adaptive, Teacher (reluari pe piete trecute). **NU** se pretinde ML pe radar (acolo scrie inca „ML coming soon").
- **„On the chart, and around it."** — indicatorii Zeus (PULSAR, ARACHNE, PHOEBE, ASTRAPE + 5 de flux), BYOI, multi-timeframe, PnL Lab + registrul de semnale, demo/testnet/real, PIN + amprenta + backup criptat + chei per cont.
Logarea si blocul Install — neatinse (diff fata de backup).

### 🧠 2026-11-21 — pagina de start, runda 2: fara capturi de ecran + „Your mind vs. the market"
Operatorul: „e bine dar nu pune capturi de ecran, lasa ce era informatie" → scoase capturile Market News si Global Markets (sectiunile raman text: fraza in stanga, punctele cheie in dreapta; pe telefon una sub alta). Cele 5 radare raman (sunt desene ale radarului, nu capturi) — de intrebat daca le vrea scoase.
Apoi: „fa ceva smecher cu tot ce e in zeus, psihologic … nu sari ce aveam, adauga" → sectiune NOUA dupa radare, **„Your mind vs. the market."**: 12 randuri, impulsul traderului (stanga, Cinzel, sters — vocea interioara) → raspunsul Zeus (dreapta, clar): intrare impulsiva → fuziunea semnalelor + portile (HESITANT); „o sa revina" → DSL; „recuperez" → limite de risc + cooldown + kill switch; „de ce a picat" → Market News masurat; tunel pe un chart → Global Markets; „nu vad mana mare" → ICHNOS / lichidari / book / Quant Monitor; „am mai vazut asta" → deja vu + sablon; „repet greseala" → jurnal + post-mortem + raport psihologic; „cutie neagra" → ML auditabil (Thompson sampling, jurnal de influenta); „nu pot sta treaz" → ARES + creierul pe server + alerte; „vreau sa gandesc cu voce tare" → OMEGA; „daca pica bursa/sistemul" → chei izolate Binance/Bybit, failover, doctorul sistemului. **Nimic scos:** raman radarele, stirile, pietele, „Built on order flow", „Also inside", randul de incredere. Logarea si blocul Install — neatinse (diff fata de backup). Imaginile news.webp / markets.webp raman in `public/assets/landing/` nefolosite.

### 🏠 2026-11-21 — pagina de start: cele 11 carduri inlocuite cu o prezentare de produs (static, fara build/reload)
Cerut de operator: „uita-te la pagina web de start … ce lipseste … in loc de carduri ceva mai profi … fa backup … nu schimba pagina de login si codurile de jos … eu ma uit, daca nu e bine revenim".
**Backup:** `public/login.html.bak-pre-landing-pro-20261121` (ignorat de git) + tag git `pre-landing-pro`. **Revenire:** `cp public/login.html.bak-pre-landing-pro-20261121 public/login.html` (sau `git checkout pre-landing-pro -- public/login.html`).
**Neatinse (verificat cu diff fata de backup):** caseta de logare (Sign in / Request an invite) si blocul Install (QR + codul de bare). Banda de preturi de sus si subsolul — neschimbate.
**Nou, in locul cardurilor** (`<main class="zl">`, CSS `zl-*`, aceleasi culori ca pagina):
- titlu „See what moves the market." + o fraza; **The market has a mood** — 5 radare desenate cu codul REAL al radarului (CALM / ALERT / HESITANT / NERVOUS / CONFUSED, fundal transparent), replay 30 s, share, merge pe server; **Know what moved it** — captura reala MARKET NEWS (18 surse, reactia masurata, calendar, rezumat AI, alerte); **Crypto, next to everything else** — captura reala GLOBAL MARKETS (105 piete, corelatia cu BTC, risk-on/off); **Built on order flow, guarded by rules** — ICHNOS, liquidation map, NEREUS, Quant Monitor, protectia DSL, limitele de risc; „Also inside" (ARES, OMEGA, Binance/Bybit, jurnal, Telegram); rand de incredere („Information, not advice / Measured, not guessed / Sources named").
- scos limbajul intern („Ring5 Bandit · Thompson Sampling", „quarantine manager").
- imagini in `public/assets/landing/` (WebP, ≤ 62 KB, `loading="lazy"`), facute din componentele reale cu date publice, fara date de cont. Pe telefon radarele se deruleaza orizontal, sectiunile se aseaza una sub alta.
Verificat randat la 1440 si 390 px.

### ™ b415 v1.7.389 (2026-11-21) — ™ dublu, de proba
Operatorul: „mai mare, fa-l dublu sa vad cum e" → `.zt-tm` 0,55em → 1,1em (se poate reveni la 0,55 dintr-o linie).

### ™ b414 v1.7.388 (2026-11-21) — ™ putin mai mare
Operatorul: „se vede, fa-l un pic mai mare" → `.zt-tm` 0,42em → 0,55em.

### ™ b413 v1.7.387 (2026-11-21) — ™ langa ZEU'S in antet (client, fara reload)
Cerut de operator („eu vb de zeus din header stanga sus"). `Header.tsx`: `<sup class="zt-tm">™</sup>` dupa „ZEU'S"; stil in `app.css` (clasa proprie, font obisnuit — Cinzel n-are glifa ™ — 0,42em, ridicat, aceeasi culoare, fara umbra). ™ = marca revendicata, permisa fara inregistrare; **®** doar dupa inregistrare (EUIPO / OSIM). Recomandat: cautare TMview / OSIM pentru „ZEUS" in clasele 9 si 36 inainte de reclama.

### 🔌 b412 v1.7.386 (2026-11-21) — preturile ETH / SOL / BNB / XRP de sus apareau „—" (client, fara reload)
Poza operatorului: BTC cu pret, celelalte patru cu „—". **Cauza:** pe calea prin server (WS proxy) caseta se abona o singura data, la montare, cu `wsMarketBridge.subscribeWatchlist` → `ws.send`, care **arunca mesajul daca soclul nu e inca deschis**, iar la reconectare (revenire din fundal) abonarea nu se retrimitea. Jurnal: „wss clients: 2, subs: 0". Preturile veneau doar din difuzarea generala la 10 s → „—" in primele secunde (sau dupa fiecare revenire). Binance REST raspunde normal (200), fara ban. **Reparat:** lista de monede e tinuta minte; se reincearca la 1 s pana trece (max 60 s) si se retrimite la fiecare `reconnect`; serverul raspunde la abonare cu ultimele preturi (`_sendCachedValues`). Test `services/__tests__/wlSubscribeRetry`. Client 2.337 verzi.
Si: ™ langa ZEU'S — operatorul a intrebat; raspuns: ™ e permis fara inregistrare (® doar dupa), cu recomandarea unei cautari TMview / OSIM. **Pus in b413** (v. mai jos).

### 📌 DE FACUT (NU ACUM) — pagina web publica sa arate ce e nou (notat 2026-11-21, la cererea operatorului)
Operatorul: „sa facem sa nu uitam pagina web sa o actualizam cu ce avem nou … dar asta nu acum, doar trece sa stim".
De adaugat pe pagina de prezentare (landing) cand se decide:
- **Radarul creierului pe server** (b391–b400): starile CALM / ALERT / HESITANT / NERVOUS / CONFUSED, fiecare cu culoarea ei; replay de max 30 s; deja vu, sablon, poze si share (WhatsApp, Telegram, Facebook, X, Discord) — merg si cu telefonul inchis.
- **GLOBAL MARKETS** (b407–b408): 105 active traditionale live (aur, petrol, indici, actiuni, valute), corelatia cu BTC pe 30 de zile, risk-on / risk-off, bursa deschisa / inchisa.
- **MARKET NEWS** (b410): 18 surse gratuite, aceeasi stire grupata, reactia MASURATA a pietei dupa fiecare stire, calendar economic, rezumat AI (OMEGA), alerte in aplicatie + Telegram.
- **ICHNOS** (footprint) activ implicit, cu setari complete; vederea pe toata latimea pe PC (b411).
Atentie la formulare: „information only", „moved after" (nu „because"), fara promisiuni de profit.

### 🖥️ b411 v1.7.385 (2026-11-21) — PC: creierul pe toata latimea (client, fara reload)
Cerut de operator (poze de pe laptop): „sa se inscrie pe toata pagina ca latime … raman 2 bare negre stanga dreapta". Cauza: b398 a centrat blocul creierului la 760 px. Acum `brainUI.ts` imparte marcajul in `.zb7-l` (radar + banda de stare) si `.zb7-r` (restul); de la **1100 px**: grila `minmax(0,760px) | minmax(360px,1fr)`, radarul ramane la aceeasi marime, informatiile umplu restul latimii (max 1680 px). Sub 1100 px: o coloana, ca inainte; telefonul neschimbat. Verificat randat cu blocul REAL (startBrain) si CSS-ul aplicatiei la 1600 / 900 / 390 px.

### 📰 b410 v1.7.384 (2026-11-21) — MARKET NEWS: stiri + reactia MASURATA + calendar economic + rezumat AI + alerte (server + client, reload)
**Cerut de operator:** „sub markets … o casuta cu news … stirile principale care influenteaza piata, bursa, crypto … sa faca corelatie … surse gratuite … calendar economic … sa fim blindati … omega daca nu limiteaza bagal, daca limiteaza coming soon".

**Surse (toate verificate de pe server, 18/18 raspund):** Bloomberg Markets, FT Markets, MarketWatch ×3, Investing.com, OilPrice, Kitco, Cointelegraph, The Block, Decrypt, Bitcoin Magazine, CryptoSlate, Bitcoin.com, Fed (comunicate + discursuri), ECB, SEC. Calendar: ForexFactory (JSON public saptamanal; saptamana urmatoare apare DUMINICA — panoul o spune). **Refuza robotii si NU se ocolesc:** CoinDesk, CNBC, FXStreet, DailyFX, BLS, Treasury. Afisam doar titlu + sursa + ora + link.

**Server — `services/newsFeed.js`** (fara dependinte noi; cititor RSS/Atom propriu):
- fluxuri la 3 min, calendar la 30 min (ForexFactory cere menajament), preturi Gate la 1 min;
- **etichete** (25: BTC, ETH, FED, CPI/INFLATION, JOBS, ECB, DOLLAR, TARIFFS, STOCKS, GOLD, OIL, NVDA, TSLA…) → contractul Gate cu care se masoara;
- **grupare**: aceeasi poveste din mai multe surse (Jaccard ≥ 0,5, sau ≥ 0,25 cu aceeasi eticheta principala in 2 h); topul ia o singura stire pe poveste;
- **reactia MASURATA**: lumanari Gate de 1 minut → pret la publicare, +15 min, +1 h, „de atunci". Si dupa evenimentele High din calendar (S&P, BTC, aur pentru USD etc.). Pe ecran: „moved AFTER", niciodata „because";
- **impact** = surse distincte + oficial (2) + reactia (plafon 5);
- **rezumat AI (OMEGA / Groq gratuit)**: masurat contul — 1.000 cereri/zi, 8.000 tokeni/min → la 30 min (~48/zi), **plafon 60/zi** ca OMEGA din chat sa aiba prioritate; indisponibil → „AI briefing coming soon". **Doua corectii prinse pe date vii:** (1) cifrele fara semn → modelul a scris „Bitcoin dropped 3.63%" cand BTC CRESCUSE — acum sensul se trimite in cuvinte (ROSE/FELL) si promptul cere sa-l pastreze; (2) gpt-oss „gandeste" si taia raspunsul la jumatate → max 900 tokeni + doar propozitii intregi;
- **alerte**: eveniment High peste ≤15 min, comunicat oficial nou, stire din ≥3 surse in 45 min. Prin WebSocket (`news.alert`) + Telegram celor care aleg „In-app + Telegram". **La pornire, stirile existente sunt marcate anuntate** (altfel fiecare restart retrimitea notificarile); calendarul nu;
- rute `GET /api/news`, `POST /api/news/prefs` (permise si viewerilor: informare + alegerea PROPRIE); tabela `news_prefs` (migratia 429).

**Client:** `components/news/NewsBar.tsx` (sub GLOBAL MARKETS, aceeasi inaltime/paleta, titluri cu eticheta + reactia, urmatorul eveniment High in eticheta), `NewsPanel.tsx` (Headlines: rezumat AI, „What's moving markets", filtre, cautare, detalii cu tabelul de reactie si linkuri; Economic calendar: pe zile, impact, forecast/previous/actual, numaratoare inversa, reactia dupa eveniment; jos: Alerts Off / In-app / In-app + Telegram), `markets/news.ts` (un singur sondaj, alertele respecta alegerea). Banda defileaza si pe telefon (aceeasi regula pe id ca la GLOBAL MARKETS).
**Bonus:** calendarul din Quant Monitor (hardcodat cu date din 2025, expirat) e alimentat acum din calendarul real; mesajul „Calendar expirat" (in romana, in UI) → engleza.
Verificat randat cu CSS-ul aplicatiei la 390 px. Teste: server `newsFeed` (18), `viewerGate`; client `news` (9).

### 🎨 b409 v1.7.383 (2026-11-21) — fereastra COMING SOON in paleta GLOBAL MARKETS (client, fara reload)
Cerut de operator (cu poza): „la caseta coming soon vreau tot asa ceva pro fara galben". `app.css` `.z-coming-soon`: aur `#d4af37` → platina `#d6dee8` + albastru-otel `#6f9bd1`, fundal bleumarin opac, insigna Z patrata (nu cerc aurit), fara stralucire; „COMING SOON" pe un singur rand pe telefon (`white-space: nowrap`, latime max = ecran − 32 px). Verificat randat cu CSS-ul aplicatiei la 390 px. Client 2.326 verzi.

### 🎨 b408 v1.7.382 (2026-11-21) — GLOBAL MARKETS: paleta institutionala + preturile defileaza pe telefon + rezumat de stare (client, fara reload)
**Cerut de operator (cu poze):** „informatiile de langa open stau pe loc … nu vreau galben la open si markets … mai psihologic, mai pro institutional". Paleta ALEASA de el (din 3 variante): **platina + albastru-otel**.
- **Preturile stateau pe loc pe telefon — cauza:** `app.css:5757` si `main.css:12340` au `@media (max-width: 768px) { *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important } }` („kill animations for performance"). Pe orice telefon, banda se oprea dupa 0,01 ms. In verificarea mea din b407 n-am incarcat CSS-ul aplicatiei → n-am vazut. Reparat cu o regula pe id (`#zeus-markets-bar .zmk-track … !important`) — id-ul bate `*`. **Dovedit cu CSS-ul REAL incarcat:** banda = `zmk-scroll 42s x infinite`, elementul de control (punctul) = `1e-05s x1` (oprit de regula globala, cum trebuie).
- **Culori:** titlu platina `#d6dee8`, accent albastru-otel `#6f9bd1`, fundal bleumarin; fara neon. Verde/rosu DOAR pentru crestere/scadere. Pastilele BTC: puternic = otel plin, moderat = contur, invers = lila (nu rosu: nu e „rau").
- **Titlu:** „GLOBAL MARKETS", eticheta „Cross-asset · live"; pe telefon OPEN devine „›" (loc pentru preturi), inaltimea casetei = cea a benzii DEMO (53 px).
- **Rezumatul de stare** (sus in panou, `marketPulse`, PUR, doar din cifrele din lista): RISK-ON / RISK-OFF / MIXED (S&P + Nasdaq fata de aur + obligatiuni, 24h), bara cate cresc / cate scad, si „pe ce merge BTC" (cea mai mare corelatie dintre reperele macro, fara actiunile crypto). **Corectie gasita la randare:** textul spunea „even safe havens are down" cand obligatiunile CRESTEAU (conditia era pe medie) → acum doar cand FIECARE refugiu scade; altfel „Broad selling (86 of 105 falling)".
Teste: client 2.326 verzi (+6 pentru rezumat).

### 🌍 b407 v1.7.381 (2026-11-21) — MARKETS: aur, petrol, indici, actiuni, LIVE (server + client, reload)
**Cerut de operator:** „o rubrica gen stock … aur nvidia argint tesla petrol, top 100, de informare … sub caseta cu demo mode o caseta la fel de lata … corelarea cu btc … daca poti face in timp real tot fa".

**Sursa — Gate.io futures, nu Stooq.** Stooq (prima idee, intarziat 15 min) a pus un zid anti-bot (pagina cu JavaScript + problema de calcul) — NU il ocolim. Gate are catalog oficial pe categorii (`contract_type`: 456 actiuni, 18 indici, 12 metale, 3 energie, valute) si da TOATE preturile intr-o singura cerere `/futures/usdt/tickers` → timp real, fara risc de limite. Pret afisat = `index_price` (urmareste activul real). Binance futures are si el aur/argint/petrol/actiuni (XAU, XAG, CL, NVDA, TSLA, QQQ, SPY…), dar mai putine; atentie: `SPXUSDT` pe Binance e o moneda meme, NU S&P 500.

**Server — `server/services/tradfiMarkets.js`:**
- catalog de **105** active: 7 metale, 3 energie, 10 indici (S&P 500, Nasdaq 100, Dow, Russell 2000, DAX, FTSE, Nikkei, Hang Seng, ASX, KOSPI), EUR/USD, GBP/USD, TLT, ~74 actiuni mari, 9 legate de crypto (MSTR, COIN, HOOD, IBIT, CRCL, MARA, CLSK, IREN, GLXY). Toate verificate live.
- preturi la **3 s, doar cat timp cineva s-a uitat in ultimul minut** (altfel bucla se opreste singura); lumanari zilnice (grafic 7 zile + corelatie) la 6 h, in ritm de 400 ms/cerere; incalzite o data la 60 s dupa pornire.
- **corelatia cu BTC** = Pearson pe randamentele zilnice (log) pe 30 de zile, doar zilele comune; sub 15 zile → null („—"). Masurat viu: IBIT 0,97 · MSTR 0,92 · COIN 0,84 · Nasdaq 0,64 · S&P 0,63 · aur 0,53 · petrol −0,40 · EUR/USD 0,05.
- OPEN / CLOSED dupa ora locala a fiecarei burse (NYSE, Xetra, Londra, Tokyo, HK, Sydney, Seul; marfuri/valute duminica 18:00 – vineri 17:00 ET cu pauza 17–18). **Sarbatorile legale NU sunt tratate** (scris si pe ecran).
- ruta `GET /api/market/tradfi`, permisa si conturilor beta (`viewerGate`, doar informare).

**Client:**
- `components/markets/MarketsBar.tsx` — caseta de sub banda EXECUTION MODE: aceeasi latime si **aceeasi inaltime** (titlu Orbitron 18 px si pe telefon), neon + linii de scanare, accent auriu, preturile principale defileaza, buton OPEN. Fara miscare cu `prefers-reduced-motion`.
- `components/markets/MarketsPanel.tsx` — panou pe tot ecranul (sub bara telefonului, `safe-area`), activeModal `markets` → butonul Inapoi de pe Android il inchide (clasa `z-modal--open`) si derularea din spate e blocata. Grupe cu numar, cautare, sortare (crestere, scadere, cel mai asemanator cu BTC, cel mai tranzactionat), rand: pret live, 24h, grafic 7 zile, pastila BTC colorata (puternic / moderat / deloc / invers), punct verde cand bursa e deschisa; atingere → interval 24h, 30 de zile, volum, explicatia corelatiei.
- `markets/tradfi.ts` — UN SINGUR sondaj pentru caseta + panou (3 s cu panoul deschis, 6 s altfel), oprit in fundal (`startPoll`).
- Verificat RANDAT in Chrome fara ecran la 390 px, cu date reale: gasite si reparate inainte de livrare randul mai lat cu 32 px (lipsea `box-sizing`), fontul serif mostenit si „Nothing matches" la prima incarcare.

Teste: server `tradfiMarkets` (orar, corelatie, instantaneu, erori) + `viewerGate`; client `markets` (formatare, filtre, sondaj unic, caseta, panou).

### 🔍 2026-11-21 — baleiajul final pe TOATA interfata (fara cod nou)
Toate panourile citesc din aceleasi obiecte comune, deci verificarea „citit dar nescris" pe ele acopera orice panou:
- `BM.*` (45 de campuri), `S._*`, `BR.*`: **niciun camp citit fara scriitor.**
- `window.*` (873 de nume): 54 fara scriitor gasit. Verificate cele care arata a date (`allP`, `PRICES`, `currentSymbol`, `currentTF`, `SYMBOL`, `REGIME`, `ARES_*`, `wsStatus`): toate sunt REZERVE in lanturi `sursa_vie || rezerva` (prima sursa e vie: `S.symbol`, `allPrices`, `ARES.wallet`, `BM.regime`). Restul: functii expuse altfel sau `w` local (perete / balena).
- **DESCHIS, cere decizia operatorului (calea banilor):** `AT._atActive` e citit in `trading/liveApi.ts:412` si **nu e scris nicaieri** → ramura de rezerva pentru „cursa de la pornire" (pozitie noua pe bursa inainte sa soseasca lista de pozitii a serverului) nu se aprinde niciodata. Efect atenuat: pasul urmator (Phase 5C „safe-unknown") nu o declara manuala. Remediu posibil: `AT._atActive = data.atActive` acolo unde `marketDataTrading.ts:192` citeste deja `data.atActive`. NEATINS.
  **DECIS (21 nov): NU se repara.** Aprinderea ramurii ar marca drept AT o pozitie noua doar pentru ca AT e pornit: o pozitie MANUALA deschisa la pornire ar putea fi preluata (si inchisa) de creier. Starea „safe-unknown” pana sosesc pozitiile serverului e mai sigura; citirea moarta ramane inofensiva.
  **b406 v1.7.380 (cerut de operator: „poti repara asta?”):** reparat prin SCOATEREA ramurii moarte, nu prin aprinderea ei. Verificat ca reclasificarea exista si merge (`liveApi.ts`, Phase 8C1: unknown → AT cand serverul da `autoTrade === true` si pozitia are >= 3 s). Comportament identic; codul nu mai pretinde ca depinde de un semnal inexistent. Test `trading/__tests__/liveClassifyNoDeadFlag`. Client 2.314 verzi.
