#!/usr/bin/env bash
# Deploys one release of Digimart 360 staging (runbook: docs/runbooks/deploy.md).
#
#   bin/deploy.sh <image-tag>           deploy that tag (the commit SHA); used by GitHub Actions
#   bin/deploy.sh <image-tag> --seed    ...and WIPE + re-seed the database with demo data
#   bin/deploy.sh --rollback            go back to the previous release's images
#
# Order: pull -> databases up -> validate Caddyfile -> safety backup -> migrations -> start all
# and wait for health checks -> on failure, put the previous images back. Migrations are not
# reverted; they must stay backward compatible with the previous release (ADR-0005).
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
DC="$ROOT/bin/dc"
log() { printf '%s deploy: %s\n' "$(date -u +%FT%TZ)" "$*"; }
die() {
  log "ERROR: $*"
  exit 1
}

[[ -f .env ]] || die ".env is missing; run the deploy workflow (it renders .env from GitHub secrets)"
current="$(sed -n 's/^IMAGE_TAG=//p' release.env 2>/dev/null || true)"
previous="$(sed -n 's/^PREVIOUS_TAG=//p' release.env 2>/dev/null || true)"

seed=false
if [[ "${1:-}" == "--rollback" ]]; then
  [[ -n "$previous" ]] || die "no previous release recorded in release.env"
  tag="$previous"
  log "rolling back from ${current} to ${tag}"
else
  tag="${1:-}"
  [[ "$tag" =~ ^[A-Za-z0-9._-]{7,128}$ ]] || die "usage: deploy.sh <image-tag> [--seed] | --rollback"
  [[ "${2:-}" == "--seed" ]] && seed=true
fi

write_release() { # <tag> <previous tag>
  printf 'IMAGE_TAG=%s\nPREVIOUS_TAG=%s\n' "$1" "$2" > release.env.tmp
  mv release.env.tmp release.env
}
restore_release() {
  if [[ -n "$current" ]]; then
    log "putting release ${current} back"
    write_release "$current" "$previous"
    "$DC" up -d --remove-orphans || true
  fi
}

# From here on, every compose call uses the new tag.
if [[ "$tag" == "$current" ]]; then
  log "redeploying ${tag}"
  write_release "$tag" "$previous"
else
  write_release "$tag" "$current"
fi

log "pulling images ${tag}"
"$DC" --profile tools pull --quiet || {
  restore_release
  die "image pull failed (is ${tag} in GHCR, and is the server logged in?)"
}

log "starting databases"
"$DC" up -d --wait --wait-timeout 120 postgres redis mailpit

log "validating Caddyfile"
"$DC" run --rm --no-deps -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile \
  > /dev/null || {
  restore_release
  die "Caddyfile is invalid"
}

if [[ "${SKIP_BACKUP:-false}" != "true" ]]; then
  log "safety backup before migrations"
  "$DC" run --rm --no-deps -T backup backup.sh || {
    restore_release
    die "pre-deploy backup failed"
  }
fi

log "running migrations"
"$DC" --profile tools run --rm -T migrate || {
  restore_release
  die "migrations failed"
}

if [[ "$seed" == "true" ]]; then
  log "seeding demo data (wipes the database)"
  "$DC" --profile tools run --rm -T migrate node dist/seed/prisma/seed.js
fi

log "starting release ${tag}"
if ! "$DC" up -d --remove-orphans --wait --wait-timeout 180; then
  "$DC" ps
  "$DC" logs --tail=80 api worker web caddy || true
  restore_release
  die "release ${tag} did not become healthy; previous release restored"
fi

# Prove the containers run the tag we asked for.
running="$("$DC" exec -T api wget -qO- http://127.0.0.1:4000/health | sed -n 's/.*"version":"\([^"]*\)".*/\1/p')"
[[ "$running" == "$tag" ]] || die "api reports version '${running}', expected '${tag}'"

# Keep the images of this release and the previous one (fast rollback); drop the rest.
keep="${tag}|$(sed -n 's/^PREVIOUS_TAG=//p' release.env)"
docker image ls --format '{{.Repository}}:{{.Tag}}' |
  grep '/digimart360-' | grep -Ev ":(${keep})\$" | xargs -r docker image rm > /dev/null 2>&1 || true
docker image prune -f > /dev/null

log "release ${tag} is live"
