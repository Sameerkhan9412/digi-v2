#!/bin/sh
# One PostgreSQL backup: custom-format dump, verified, kept BACKUP_RETENTION_DAYS days locally,
# optionally copied off-site and reported to a heartbeat monitor. Safe to run by hand:
#   bin/dc exec backup backup.sh
set -eu

log() { echo "{\"level\":\"$1\",\"service\":\"backup\",\"msg\":\"$2\"$3}"; }
fail() {
  log error "$1" ""
  [ -n "${BACKUP_HEARTBEAT_URL:-}" ] && wget -q -O /dev/null -T 10 "${BACKUP_HEARTBEAT_URL}/fail" || true
  exit 1
}

: "${PGHOST:=postgres}" "${PGUSER:=digimart}" "${PGDATABASE:=digimart}"
: "${PGPASSWORD:?PGPASSWORD is required}"
export PGHOST PGUSER PGDATABASE PGPASSWORD
ENV_NAME="${APP_ENV:-staging}"
RETENTION="${BACKUP_RETENTION_DAYS:-30}"

stamp=$(date -u +%Y%m%dT%H%M%SZ)
file="/backups/digimart-${ENV_NAME}-${stamp}.dump"
started=$(date -u +%s)

pg_dump --format=custom --compress=6 --no-owner --no-privileges --file="${file}.partial" \
  || { rm -f "${file}.partial"; fail "pg_dump failed"; }
# A dump that pg_restore cannot read is not a backup.
pg_restore --list "${file}.partial" > /dev/null || { rm -f "${file}.partial"; fail "dump is unreadable"; }
mv "${file}.partial" "${file}"
chmod 600 "${file}"
size=$(wc -c < "${file}")
log info "backup written" ",\"file\":\"$(basename "$file")\",\"bytes\":${size},\"seconds\":$(( $(date -u +%s) - started ))"

# Off-site copy (recommended: a VPS disk failure takes local backups with it).
if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
  endpoint=""
  [ -n "${BACKUP_S3_ENDPOINT:-}" ] && endpoint="--endpoint-url ${BACKUP_S3_ENDPOINT}"
  # shellcheck disable=SC2086
  aws s3 cp --only-show-errors $endpoint "${file}" \
    "s3://${BACKUP_S3_BUCKET}/${BACKUP_S3_PREFIX:-digimart}/${ENV_NAME}/$(basename "$file")" \
    || fail "off-site upload failed"
  log info "copied off-site" ",\"bucket\":\"${BACKUP_S3_BUCKET}\""
fi

find /backups -name "digimart-${ENV_NAME}-*.dump" -type f -mtime +"${RETENTION}" -print -delete \
  | sed 's/^/pruned /' || true

[ -n "${BACKUP_HEARTBEAT_URL:-}" ] && wget -q -O /dev/null -T 10 "${BACKUP_HEARTBEAT_URL}" || true
