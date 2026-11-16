#!/usr/bin/env bash
# Restores the PRODUCTION database from a backup file (runbook: docs/runbooks/production-deploy.md).
#
#   bin/restore.sh                                          list available backups
#   bin/restore.sh digimart-production-20261111T213000Z.dump   restore one
#
# Takes a safety backup of the current database first, stops the apps, replaces the
# database, applies any newer migrations, clears cached pages and starts the apps again.
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
DC="$ROOT/bin/dc"
log() { printf '%s restore: %s\n' "$(date -u +%FT%TZ)" "$*"; }

if [[ $# -eq 0 ]]; then
  echo "Backups (newest first):"
  "$DC" run --rm --no-deps -T backup sh -c 'ls -1t /backups/*.dump 2>/dev/null | xargs -r -n1 basename'
  exit 0
fi

file="$(basename "$1")"
[[ "$file" =~ ^digimart-[a-z]+-[0-9]{8}T[0-9]{6}Z\.dump$ ]] || {
  echo "Not a backup file name: $file"
  exit 1
}
"$DC" run --rm --no-deps -T backup test -f "/backups/$file" || {
  echo "backups/$file not found"
  exit 1
}

echo "This REPLACES the PRODUCTION database with $file."
echo "Every change made since that backup is lost. Type 'restore production' to continue:"
read -r answer
[[ "$answer" == "restore production" ]] || {
  echo "Cancelled."
  exit 1
}

log "safety backup of the current database"
"$DC" run --rm --no-deps -T backup backup.sh

log "stopping api, worker and web"
"$DC" stop api worker web

log "recreating the database"
"$DC" exec -T postgres psql -v ON_ERROR_STOP=1 -U digimart -d postgres \
  -c 'DROP DATABASE IF EXISTS digimart WITH (FORCE)' \
  -c 'CREATE DATABASE digimart OWNER digimart'

log "restoring $file"
"$DC" run --rm --no-deps -T backup \
  pg_restore --no-owner --no-privileges --exit-on-error --dbname=digimart "/backups/$file"

log "applying migrations newer than the backup"
"$DC" --profile tools run --rm -T migrate

log "clearing cached pages in Redis"
"$DC" exec -T redis sh -c "redis-cli --scan --pattern 'cache:*' | xargs -r redis-cli del" > /dev/null

log "starting api, worker and web"
"$DC" up -d --wait --wait-timeout 180 api worker web
log "restore complete"
