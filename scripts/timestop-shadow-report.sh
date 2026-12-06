#!/usr/bin/env bash
# [b523] Raport umbra time-stop + marcaj „SL nemutat" (doar citire, DB in -readonly).
# Folosire: scripts/timestop-shadow-report.sh [zile=7]
# delta = ce ar fi dat taierea la N minute minus rezultatul real (PnL brut, fara comisioane; + = time-stop-ul castiga).
set -euo pipefail
DAYS="${1:-7}"
[[ "$DAYS" =~ ^[0-9]+$ ]] || { echo "zile = numar"; exit 1; }
DB="$(cd "$(dirname "$0")/.." && pwd)/data/zeus.db"
Q() { timeout 600 nice -n 19 sqlite3 -readonly -header -column "file:$DB?mode=ro" "$1"; }
echo "== Umbra time-stop, ultimele $DAYS zile (pozitii cu _tsShadow) =="
for M in 10 20 30; do
  echo "-- la $M min --"
  Q "WITH t AS (SELECT json_extract(data,'\$.closePnl') real, json_extract(data,'\$._tsShadow.\"$M\"') c
       FROM at_closed WHERE closed_at >= datetime('now','-$DAYS days') AND json_type(data,'\$._tsShadow') IS NOT NULL)
     SELECT count(*) pozitii,
            sum(json_extract(c,'\$.cut')) ar_fi_taiate,
            round(sum(CASE WHEN json_extract(c,'\$.cut') THEN real END),2) real_taiate,
            round(sum(CASE WHEN json_extract(c,'\$.cut') THEN json_extract(c,'\$.pnl') END),2) umbra_taiate,
            round(sum(CASE WHEN json_extract(c,'\$.cut') THEN json_extract(c,'\$.pnl') - real END),2) delta_usd,
            sum(CASE WHEN json_extract(c,'\$.cut') AND real > 0 THEN 1 END) castigatori_pierduti
     FROM t WHERE c IS NOT NULL;"
done
echo "== Iesiri dupa marcajul dslSlMoved =="
Q "SELECT json_extract(data,'\$.closeReason') motiv,
          CASE json_extract(data,'\$.dslSlMoved') WHEN 1 THEN 'mutat' WHEN 0 THEN 'NEMUTAT' ELSE '-' END sl,
          count(*) n, round(sum(json_extract(data,'\$.closePnl')),2) pnl
   FROM at_closed WHERE closed_at >= datetime('now','-$DAYS days') AND json_type(data,'\$.dslSlMoved') IS NOT NULL
   GROUP BY 1,2 ORDER BY n DESC;"
