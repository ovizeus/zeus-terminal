<!-- generat din docs/BOOK_OF_ALL.md linia 15698 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 📮 2026-11-29 — emailurile trec pe Brevo, de pe noreply@zeus-terminal.com

In loc de smtp.gmail.com cu adresa @gmail.com (proba de inscriere ajunsese in Spam). Domeniul era deja Authenticated (DKIM), expeditorul nou Verified, cheia SMTP pusa de operator cu intrare ascunsa (`/root/zeus-brevo.sh`), testata (`verify`) inainte de mutare. Modificat doar .env (SMTP_HOST/USER/PASS/FROM). Revenire: `/root/env-backup-20261129-132346-before-brevo` + reload. Email de proba plecat 13:23 UTC. **De facut:** operatorul confirma sosirea; apoi blocare IP pentru cheile SMTP in Brevo; stersul cheilor nefolosite.
