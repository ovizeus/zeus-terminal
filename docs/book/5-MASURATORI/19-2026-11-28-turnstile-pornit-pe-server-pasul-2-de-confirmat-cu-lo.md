<!-- generat din docs/BOOK_OF_ALL.md linia 15597 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🤖 2026-11-28 — Turnstile PORNIT pe server (pasul 2) — de confirmat cu login real

Widget `Zeus` (Managed, `zeus-terminal.com`), chei puse de operator cu `bash /root/zeus-chei.sh` (secretul nu trece prin chat).
Inainte de reload, secretul verificat la `siteverify`: **respins** — intrasera 31 de caractere in plus in fata (lipire dubla/partiala); pastrate doar ultimele 35, acceptate de Cloudflare. Backup `.env` in `/root/env-backup-*`.
Dupa reload: `/auth/turnstile-config` da cheia publica; login fara token si cu token fals → **403**.
**Ramas:** operatorul testeaza login-ul intr-o fereastra privata si in aplicatie; ABIA APOI scoate regulile Cloudflare de login/reset (Bot Fight Mode ramane).
**Revenire:** scoti liniile `TURNSTILE_*` din `.env` + `sudo -u zeus pm2 reload zeus --update-env`.
⚠️ Lectie: scriptul de chei verifica doar forma; secretul trebuie confirmat la `siteverify` inainte de reload.
