<!-- generat din docs/BOOK_OF_ALL.md linia 15589 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🚦 2026-11-28 — limita nginx pe `/auth/`: strict pe TRIMITERI, separat pe citiri (aprobat de operator)

**Problema (a muscat si la b230):** o singura limita, 10/min rafala 5, pe tot `/auth/` — inclusiv citirile aplicatiei. Reprodus pe un nginx temporar: din 30 de GET-uri treceau 6, apoi **si login-ul si PIN-ul erau refuzate (503)**.
**Acum** (`/etc/nginx/conf.d/zeus-security-headers.conf`, copie in `scripts/nginx/`): `zeus_auth_w` 10/min rafala 5 — tot ce NU e GET/HEAD, plus `check-ref` (cautare publica); `zeus_auth_r` 120/min rafala 40 — citirile. Login-ul ramane limitat la fel.
**Proba:** acelasi nginx temporar: 30/30 citiri, login 6 in rafala, check-ref strict. Pe viu: `nginx -t` ok, fara `emerg`, fara refuzuri. Test `tests/unit/nginxAuthLimit.test.js` (3; picau inainte). Fara schimbare de cod/versiune, fara pm2 reload.
⚠️ La schimbarea cheii unei zone `limit_req` se schimba si numele zonei, altfel reload-ul esueaza in tacere.
**Revenire:** `cp data/nginx-limits.bak-20261128 /etc/nginx/conf.d/zeus-security-headers.conf; cp data/nginx-zeus-terminal.bak-20261128-limit /etc/nginx/sites-available/zeus-terminal; nginx -t && systemctl reload nginx` (backup-ul de site are deja Origin Pulls). Tag pre-b446 / post-limit-auth.
