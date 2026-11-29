<!-- generat din docs/BOOK_OF_ALL.md linia 15 — NU edita aici, editeaza cartea si rulezi scripts/book-split.py -->

## 🚚 DACĂ SCHIMB SERVERUL — lista (scrisă 2026-11-29)

> **⚠️ De făcut ACUM, nu în ziua mutării.** Backupul de noapte de pe Drive conține **doar baza** (`data/zeus.db`),
> criptată cu o cheie care stă **numai pe server**. Dacă serverul se pierde și cheia nu e salvată în altă parte,
> **backupul nu se mai poate deschide**. Iar cheile de exchange din bază se citesc doar cu `ENCRYPTION_KEY` din `.env`.

### 1. De salvat în afara serverului (nu sunt pe GitHub, nici pe Drive)
- [ ] `/root/.zeus_backup_key` — deschide backupurile de pe Drive
- [ ] `/opt/zeus-terminal/.env` — `ENCRYPTION_KEY`, `JWT_SECRET`, Brevo, Turnstile, Telegram, `ADMIN_HOST`
- [ ] `/etc/ssl/zeus/` — certificatul de origine (`cert.pem`, `key.pem`)
- [ ] `/root/.config/rclone/rclone.conf` — accesul la Drive
- [ ] `/opt/zeus-terminal/scripts/offsite-backup.conf`
- [ ] `crontab -l` (root) și `crontab -l -u zeus`
- [ ] restul din `data/` dacă îl vrei (fișiere urcate în Book, jurnale de audit)

### 2. Ce trebuie schimbat pentru că se schimbă adresa IP
- [ ] **Brevo** → Security → **Authorized IPs**: adaugi noile adrese (IPv4 și IPv6). **Altfel nu mai pleacă niciun email** (nici codurile de login). Acum: `178.104.64.124`, `2a01:4f8:1c19:bc68::1`
- [ ] **Cloudflare → DNS**: `zeus-terminal.com`, `www`, `admin` spre adresa nouă (cu norul portocaliu)
- [ ] **Binance / Bybit**: dacă cheile API au restricție pe IP, pui adresa nouă

### 3. Refacerea pe serverul nou
- [ ] utilizator `zeus`, **Node 20.20.2**, codul de pe GitHub în `/opt/zeus-terminal`, legătura `/root/zeus-terminal` → `/opt/zeus-terminal` (cron-urile o folosesc)
- [ ] baza: `scripts/offsite-restore.sh <fișier.enc> data/zeus.db` (cu cheia de la punctul 1), proprietar `zeus`
- [ ] `.env` pus la loc, pm2 al utilizatorului `zeus` + serviciul de pornire
- [ ] nginx din `scripts/nginx/`, certificatul la loc
- [ ] firewall: 22, iar 80/443 **doar Cloudflare** (`scripts/cf-origin-lock.sh`); apoi `scripts/origin-pulls.sh enable`
- [ ] fail2ban, cheile SSH, cron-urile

### 4. Verificare înainte de a opri serverul vechi
- [ ] site-ul și `admin.` merg · login cu codul pe email · mesaj Telegram la pornire
- [ ] o probă de email · backupul de la 03:30 a doua zi
- [ ] **un singur server pornit cu tranzacționarea** — două servere pe aceleași chei = ordine duble

---
