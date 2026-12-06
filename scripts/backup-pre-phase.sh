#!/usr/bin/env bash
# Zeus migration — pre-phase backup (idempotent, safe-to-rerun)
#
# Usage:
#   bash scripts/backup-pre-phase.sh <phase-name> [--no-db]
#     phase-name: alphanumeric + hyphens, e.g. "00" or "03-at-store"
#     --no-db:    skip the database snapshot (code/config/build only — fast)
#   env ZEUS_BACKUP_ROOT   destination (default /root/zeus-terminal-backups, created if missing)
#   env ZEUS_BACKUP_NO_TAG=1  do not create the git tag
#
# [b516 2026-12-06] Reparat: (1) se oprea din prima — directorul de backup nu mai exista si scriptul
# cerea „setup"; acum il creeaza. (2) copia bazei cu `.backup` NU se termina pe baza vie de 12,8 GB
# (dovedit la b277: SQLite reia copia de la pagina 0 la fiecare scriere) → `VACUUM INTO` pe o conexiune
# READ-ONLY, cu nice/ionice si plafon de timp, ca backup-ul de noapte. (3) verifica spatiul pe disc
# inainte. (4) rulat ca root pe repo-ul lui `zeus`, git refuza („dubious ownership") → safe.directory,
# iar .git se da inapoi lui zeus. (5) `quick_check` in loc de `integrity_check` (minute, nu ore).
#
# Produces:
#   /root/zeus-terminal-backups/git/<phase>-<ts>.info
#   /root/zeus-terminal-backups/db/zeus-<phase>-<ts>.db  (+ .sha256)
#   /root/zeus-terminal-backups/userdata/<phase>-<ts>/   (user_ctx + sync_user)
#   /root/zeus-terminal-backups/build/<phase>-<ts>/      (public/app + public/js)
#   /root/zeus-terminal-backups/archive/<phase>-<ts>.tar.gz  (source + config)
#   /root/zeus-terminal-backups/reports/<phase>-<ts>.report.txt
#
# Also creates git tag: migration/phase-<phase>-pre  (pointing at HEAD)
#
# Exit codes: 0 ok, 1 usage, 2 pre-check fail, 3 git fail, 4 db fail, 5 copy fail

set -euo pipefail

# ─── Config ───
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
BACKUP_ROOT="${ZEUS_BACKUP_ROOT:-/root/zeus-terminal-backups}"
DB_PATH="${REPO_ROOT}/data/zeus.db"
GIT=(git -c "safe.directory=${REPO_ROOT}")

# ─── Args ───
if [[ $# -lt 1 ]]; then
    echo "Usage: $0 <phase-name>" >&2
    echo "Example: $0 00" >&2
    echo "Example: $0 03-at-store" >&2
    exit 1
fi

PHASE="$1"
shift
NO_DB=0
for a in "$@"; do
    case "$a" in
        --no-db) NO_DB=1 ;;
        *) echo "ERROR: unknown option: $a" >&2; exit 1 ;;
    esac
done
if [[ ! "$PHASE" =~ ^[a-zA-Z0-9._-]+$ ]]; then
    echo "ERROR: phase name must be alphanumeric + ._- only, got: $PHASE" >&2
    exit 1
fi

TS="$(date +%Y%m%d-%H%M%S)"
STAMP="${PHASE}-${TS}"

# ─── Pre-checks ───
[[ -d "$REPO_ROOT/.git" ]] || { echo "ERROR: $REPO_ROOT is not a git repo" >&2; exit 2; }
mkdir -p "$BACKUP_ROOT"/{git,db,userdata,build,archive,reports} || { echo "ERROR: cannot create $BACKUP_ROOT" >&2; exit 2; }
[[ -f "$DB_PATH" ]] || { echo "ERROR: DB not found at $DB_PATH" >&2; exit 2; }
command -v sqlite3 >/dev/null || { echo "ERROR: sqlite3 not installed" >&2; exit 2; }
command -v tar >/dev/null || { echo "ERROR: tar not installed" >&2; exit 2; }

cd "$REPO_ROOT"

echo "════════════════════════════════════════════════════════════"
echo "  Zeus pre-phase backup — phase=${PHASE} ts=${TS}"
echo "════════════════════════════════════════════════════════════"

# ─── 1. Git info + tag ───
GIT_HEAD="$("${GIT[@]}" rev-parse HEAD)"
GIT_BRANCH="$("${GIT[@]}" rev-parse --abbrev-ref HEAD)"
GIT_DIRTY="clean"
if ! "${GIT[@]}" diff-index --quiet HEAD -- 2>/dev/null; then
    GIT_DIRTY="dirty"
fi

GIT_TAG="migration/phase-${PHASE}-pre"
if [[ "${ZEUS_BACKUP_NO_TAG:-0}" == "1" ]]; then
    GIT_TAG="(none — ZEUS_BACKUP_NO_TAG=1)"
    echo "[git] tag skipped (ZEUS_BACKUP_NO_TAG=1)"
elif "${GIT[@]}" rev-parse --verify "refs/tags/${GIT_TAG}" >/dev/null 2>&1; then
    echo "[git] Tag ${GIT_TAG} already exists; skipping (re-run detected)"
else
    "${GIT[@]}" tag "${GIT_TAG}" -m "Pre-phase ${PHASE} snapshot @ ${TS} | HEAD=${GIT_HEAD} branch=${GIT_BRANCH} wt=${GIT_DIRTY}" HEAD
    echo "[git] ✓ tag ${GIT_TAG} created on ${GIT_HEAD}"
fi

# rulat ca root: tag-ul nou e al lui root → .git inapoi la zeus (altfel commit/push-urile lui zeus pica)
if [[ "$(id -u)" == "0" ]] && id zeus >/dev/null 2>&1 && [[ "$(stat -c %U "${REPO_ROOT}/.git")" == "zeus" ]]; then
    chown -R zeus:zeus "${REPO_ROOT}/.git"
fi

GIT_INFO="${BACKUP_ROOT}/git/${STAMP}.info"
{
    echo "phase=${PHASE}"
    echo "timestamp=${TS}"
    echo "branch=${GIT_BRANCH}"
    echo "head_sha=${GIT_HEAD}"
    echo "working_tree=${GIT_DIRTY}"
    echo "tag=${GIT_TAG}"
    echo "---"
    "${GIT[@]}" status --short
    echo "---"
    "${GIT[@]}" log --oneline -5
} > "${GIT_INFO}"
echo "[git] ✓ info → ${GIT_INFO}"

# ─── 2. DB snapshot: VACUUM INTO pe conexiune READ-ONLY (ca backup-ul de noapte) ───
DB_DST="${BACKUP_ROOT}/db/zeus-${STAMP}.db"
if [[ "${NO_DB}" == "1" ]]; then
    DB_DST="(skipped — --no-db)"
    INTEGRITY="skipped"
    DB_SIZE="-"
    echo "[db] skipped (--no-db)"
else
    DB_BYTES="$(stat -c %s "${DB_PATH}")"
    AVAIL_BYTES="$(df -B1 --output=avail "${BACKUP_ROOT}" | tail -1 | tr -d ' ')"
    NEED_BYTES=$(( DB_BYTES + DB_BYTES / 5 + 5 * 1024 * 1024 * 1024 ))   # copia + 20 % + 5 GB rezerva
    if (( AVAIL_BYTES < NEED_BYTES )); then
        echo "ERROR: not enough disk space for the DB snapshot: need ~$(( NEED_BYTES / 1073741824 )) GB, free $(( AVAIL_BYTES / 1073741824 )) GB. Use --no-db or free space." >&2
        exit 4
    fi
    echo "[db] snapshotting ${DB_PATH} → ${DB_DST} (read-only VACUUM INTO, low priority)"
    timeout 45m nice -n 19 ionice -c3 sqlite3 -readonly "${DB_PATH}" "VACUUM INTO '${DB_DST}';" \
        || { echo "ERROR: VACUUM INTO failed or timed out" >&2; rm -f "${DB_DST}"; exit 4; }
    INTEGRITY="$(timeout 30m nice -n 19 sqlite3 -readonly "${DB_DST}" "PRAGMA quick_check;" | head -1)"
    if [[ "${INTEGRITY}" != "ok" ]]; then
        echo "ERROR: DB quick_check failed: ${INTEGRITY}" >&2
        exit 4
    fi
    sha256sum "${DB_DST}" > "${DB_DST}.sha256"
    DB_SIZE="$(du -h "${DB_DST}" | awk '{print $1}')"
    echo "[db] ✓ ${DB_DST} (${DB_SIZE}, quick_check=${INTEGRITY})"
fi

# ─── 3. User data ───
USERDATA_DST="${BACKUP_ROOT}/userdata/${STAMP}"
mkdir -p "${USERDATA_DST}"
if [[ -d "${REPO_ROOT}/data/user_ctx" ]]; then
    cp -a "${REPO_ROOT}/data/user_ctx" "${USERDATA_DST}/" || { echo "ERROR: user_ctx copy failed" >&2; exit 5; }
fi
if [[ -d "${REPO_ROOT}/data/sync_user" ]]; then
    cp -a "${REPO_ROOT}/data/sync_user" "${USERDATA_DST}/" 2>/dev/null || true
fi
if [[ -f "${REPO_ROOT}/data/audit.jsonl" ]]; then
    tail -n 10000 "${REPO_ROOT}/data/audit.jsonl" > "${USERDATA_DST}/audit.tail.jsonl" || true
fi
[[ -f "${REPO_ROOT}/data/metrics_snapshot.json" ]] && cp -a "${REPO_ROOT}/data/metrics_snapshot.json" "${USERDATA_DST}/" 2>/dev/null || true
[[ -f "${REPO_ROOT}/data/riskState.json" ]] && cp -a "${REPO_ROOT}/data/riskState.json" "${USERDATA_DST}/" 2>/dev/null || true
USERDATA_SIZE="$(du -sh "${USERDATA_DST}" | awk '{print $1}')"
echo "[userdata] ✓ ${USERDATA_DST} (${USERDATA_SIZE})"

# ─── 4. Live build snapshot ───
BUILD_DST="${BACKUP_ROOT}/build/${STAMP}"
mkdir -p "${BUILD_DST}"
if [[ -d "${REPO_ROOT}/public/app" ]]; then
    cp -a "${REPO_ROOT}/public/app" "${BUILD_DST}/" || { echo "ERROR: public/app copy failed" >&2; exit 5; }
fi
if [[ -d "${REPO_ROOT}/public/js" ]]; then
    cp -a "${REPO_ROOT}/public/js" "${BUILD_DST}/" 2>/dev/null || true
fi
if [[ -f "${REPO_ROOT}/server/version.js" ]]; then
    cp -a "${REPO_ROOT}/server/version.js" "${BUILD_DST}/" 2>/dev/null || true
fi
BUILD_SIZE="$(du -sh "${BUILD_DST}" | awk '{print $1}')"
echo "[build] ✓ ${BUILD_DST} (${BUILD_SIZE})"

# ─── 5. Source archive (tar.gz) ───
ARCHIVE_DST="${BACKUP_ROOT}/archive/${STAMP}.tar.gz"
echo "[archive] creating ${ARCHIVE_DST}"

# Build include list: required entries + optional files that actually exist.
INCLUDES=(
    client/src
    server
    public/app
    public/js
    scripts
    package.json
    package-lock.json
    ecosystem.config.js
)
for f in .env .env.example ecosystem.config.cjs tsconfig.json vite.config.ts; do
    if [[ -f "${REPO_ROOT}/${f}" ]]; then
        INCLUDES+=("${f}")
    fi
done

tar --exclude='node_modules' \
    --exclude='.backups' \
    --exclude='public/app.BAK-before-restore' \
    --exclude='client/src/.backups' \
    --exclude='data/db_backups' \
    -czf "${ARCHIVE_DST}" \
    -C "${REPO_ROOT}" \
    "${INCLUDES[@]}" \
    2>/dev/null || { echo "ERROR: tar failed" >&2; exit 5; }

sha256sum "${ARCHIVE_DST}" > "${ARCHIVE_DST}.sha256"
ARCHIVE_SIZE="$(du -h "${ARCHIVE_DST}" | awk '{print $1}')"
echo "[archive] ✓ ${ARCHIVE_DST} (${ARCHIVE_SIZE})"

# ─── 6. Report (A.6 format) ───
REPORT="${BACKUP_ROOT}/reports/${STAMP}.report.txt"
{
    echo "════════════════════════════════════════════════════════════"
    echo " ZEUS PRE-PHASE BACKUP REPORT"
    echo "════════════════════════════════════════════════════════════"
    echo " Phase:            ${PHASE}"
    echo " Timestamp:        ${TS}"
    echo ""
    echo " Git branch:       ${GIT_BRANCH}"
    echo " Git HEAD SHA:     ${GIT_HEAD}"
    echo " Working tree:     ${GIT_DIRTY}"
    echo " Git tag:          ${GIT_TAG}"
    echo ""
    echo " Artifacts:"
    echo "   git info:       ${GIT_INFO}"
    echo "   DB snapshot:    ${DB_DST} (${DB_SIZE})"
    echo "   DB integrity:   ${INTEGRITY}"
    echo "   User data:      ${USERDATA_DST} (${USERDATA_SIZE})"
    echo "   Build:          ${BUILD_DST} (${BUILD_SIZE})"
    echo "   Archive:        ${ARCHIVE_DST} (${ARCHIVE_SIZE})"
    echo ""
    echo " Rollback command:"
    echo "   bash ${REPO_ROOT}/scripts/rollback-to-phase.sh ${PHASE}"
    echo ""
    echo " Verify integrity:"
    [[ "${NO_DB}" == "1" ]] || echo "   sha256sum -c ${DB_DST}.sha256"
    echo "   sha256sum -c ${ARCHIVE_DST}.sha256"
    echo "════════════════════════════════════════════════════════════"
} | tee "${REPORT}"
echo ""
echo "[✓] Backup complete. Report: ${REPORT}"
