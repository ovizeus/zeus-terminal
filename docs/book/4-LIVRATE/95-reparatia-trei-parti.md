<!-- generat din docs/BOOK_OF_ALL.md linia 12167 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Reparaţia, trei părţi

**1. Puls la nivel de aplicaţie, pe server.** Serverul trimitea deja `ping` de protocol la 30s, dar **browserul răspunde singur şi nu-l expune în JavaScript** — clientul nu-l poate folosi. Fără un cadru vizibil, o piaţă liniştită arată exact ca un soclu mort. Acum trimite şi `{type:'hb'}` pe acelaşi interval. Câţiva octeţi per client la 30s.

**2. `forceReconnect()` care chiar reconstruieşte.** Goleşte referinţa **înainte** de `connect()`, ca ieşirea devreme să nu mai vadă un soclu viu, şi **detaşează managerii vechi** — altfel închiderea lui întârziată ar programa o a doua reconectare şi ar alerga două socluri.

**3. Declanşatoarele.** Revenire în prim-plan (`visibilitychange`, `focus`, şi **`appStateChange` din Capacitor**, fiindcă în WebView-ul Android `visibilitychange` nu se livrează sigur), revenirea reţelei, plus o verificare la 15s cât timp eşti în faţă. Sub 10 secunde de absenţă nu se forţează nimic — o privire la o notificare nu merită o reconectare.

Şi **`isConnected()` nu mai minte**: deschis **şi** vorbind, altfel nu.

**4. Ce se re-trage.** Managerul de `reconnect` reîmprospăta deja starea AT, setările, ARES, poziţiile. Lipseau exact cele două pe care le **vezi**: **balanţa live şi lumânările**. Adăugate.
