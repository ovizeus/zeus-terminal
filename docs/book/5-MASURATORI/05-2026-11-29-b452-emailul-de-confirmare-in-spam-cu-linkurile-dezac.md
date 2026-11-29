<!-- generat din docs/BOOK_OF_ALL.md linia 15690 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 📭 2026-11-29 — b452: emailul de confirmare in Spam, cu linkurile dezactivate

Proba operatorului: mesajul a ajuns in Spam, iar programul de email a oprit butonul (in jurnal nicio deschidere). Adaugata adresa scrisa, de copiat. **Cauza de fond:** trimitem prin `smtp.gmail.com` cu adresa @gmail.com, desi domeniul are DKIM Brevo si DMARC. Recomandat (asteapta): trimitere prin Brevo de pe noreply@zeus-terminal.com; cheia SMTP o pune operatorul (intrare ascunsa).
