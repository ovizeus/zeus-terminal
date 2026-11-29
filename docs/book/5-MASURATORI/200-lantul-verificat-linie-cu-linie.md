<!-- generat din docs/BOOK_OF_ALL.md linia 12761 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## Lanţul, verificat linie cu linie

```
serverDrawdownGuard.trackEquity()   ← SINGURUL scriitor al _equityCurve
                                       şi _peakEquity. NU E CHEMAT NICĂIERI.
         ↓
getConsecutiveLosses(userId)        ← citeşte _equityCurve; harta e goală
                                       → `if (!curve) return 0`  ⇒ ÎNTOTDEAUNA 0
         ↓
getTiltModifier(userId)             ← 0 pierderi ⇒ ÎNTOTDEAUNA 1.0
         ↓
serverBrain.js:2564                 ← `confidence *= _mods.tilt`
                                       ⇒ înmulţire cu 1.0, fără niciun efect
```

**Protecţia care trebuia să reducă încrederea după o serie de pierderi n-a tras niciodată.** Scara ei e reală şi gândită — 2 pierderi la rând → ×0,92; 3 → ×0,85; 4 → ×0,80; **5+ → ×0,70** — şi nu s-a aplicat nici măcar o dată.
