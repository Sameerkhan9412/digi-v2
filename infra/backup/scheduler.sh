#!/bin/sh
# Runs backup.sh every day at BACKUP_TIME (UTC, HH:MM). Default 21:30 UTC = 03:00 IST.
# A plain sleep loop (no crond) so the job sees the container's environment.
set -eu
BACKUP_TIME="${BACKUP_TIME:-21:30}"
echo "{\"level\":\"info\",\"service\":\"backup\",\"msg\":\"scheduler started\",\"dailyAtUtc\":\"${BACKUP_TIME}\"}"

while true; do
  now=$(date -u +%s)
  target=$(date -u -d "$(date -u +%Y-%m-%d) ${BACKUP_TIME}:00" +%s)
  [ "$target" -le "$now" ] && target=$((target + 86400))
  sleep $((target - now))
  # A failed backup must not stop tomorrow's; backup.sh reports the failure itself.
  backup.sh || true
done
