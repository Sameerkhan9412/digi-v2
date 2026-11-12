# ADR-0013: Staging on one VPS (Compose + Caddy), CD from develop, backups and Sentry

- **Status:** Accepted
- **Date:** 2026-11-11
- **Hat:** DevOps engineer + System architect

## Context

Phase 2 needs a staging environment that deploys automatically on every merge to `develop` and can be rolled back. It needs backups, error tracking and structured logs, at launch cost. ADR-0005 chose a single VPS with Docker Compose and Caddy for staging. This ADR fixes the details. Production follows the same pattern with its own server, environment and secrets, behind a manual approval.

## Decision

### Topology

- **One Ubuntu 24.04 VPS** in an Indian region runs `infra/docker-compose.staging.yml`:
  - `caddy` (the only published ports: 80, 443, and 443/udp for HTTP/3);
  - `api`, `worker`, `web`;
  - `postgres:16` and `redis:7`, with password-protected volumes;
  - `mailpit`;
  - `backup`.
- **Two hosts:** `WEB_DOMAIN` → web, `API_DOMAIN` → api. The web app's server components and BFF reach the API over the internal network (`http://api:4000`). The browser and the Android team use the public API host.
- **Caddy** obtains and renews Let's Encrypt certificates and adds HSTS, `nosniff` and a referrer policy. It also sends `X-Robots-Tag: noindex` so staging never appears in search results, and writes JSON access logs. There are no `trusted_proxies`, so clients cannot spoof `X-Forwarded-For`. The API trusts exactly one hop (`TRUST_PROXY_HOPS=1`).
- **Staging catches all email in Mailpit**, at `https://WEB_DOMAIN/_mail/` behind basic auth. QA can read sign-in codes, and seeded accounts never email real people. Setting `SMTP_URL` switches to real delivery.
- **PostgreSQL runs on the VPS for staging**, not as a managed service. This is a deliberate cost trade-off: staging data is reproducible from the seed. Production keeps ADR-0005's managed PostgreSQL with point-in-time recovery.

### Images and registry

- Images are pushed to GHCR as `ghcr.io/<owner>/digimart360-{api,worker,backup}:<sha>` and `digimart360-web-staging:<sha>`.
- The web image is built per environment, because `NEXT_PUBLIC_*` values are baked in.
- Tags are full commit SHAs and are never moved. Rollback means deploying an older SHA.
- The API image also carries:
  - the compiled seed (`dist/seed`; the `tsx` dev dependency is not in production images);
  - the first-admin CLI.

### Pipeline (`.github/workflows/deploy-staging.yml`)

- **Trigger:** `push` to `develop`, or manual dispatch.
- **Tests first.** CI is a reusable workflow (`workflow_call`), so tests run before any image is built. A `workflow_run` trigger was rejected: it only fires from workflow files on the default branch (`main`), which would silently break deploys from `develop`.
- **Jobs:** CI → images (matrix) and the web image (with the `staging` environment's variables) → deploy → smoke tests.
- **One deploy at a time:** `concurrency: deploy-staging` queues deploys and never cancels a half-done one.
- **Pull credentials** are the job's own `GITHUB_TOKEN`. It is passed to `docker login` on the server and logged out right after, so no long-lived registry token lives on the server.
- **Pinned host key.** SSH uses a dedicated ed25519 deploy key and a pinned `known_hosts` (`StrictHostKeyChecking yes`).
- **Smoke tests** check that `/ready` is ok, that the API and web report the deployed SHA, that the homepage renders and that categories load.

### Secrets: GitHub is the single source of truth

- All runtime secrets and settings are **GitHub environment secrets and variables** (environment `staging`, limited to the `develop` branch).
- Each deploy renders `/opt/digimart/.env` (mode 600) with `infra/staging/render-env.sh`. It validates every value before touching the server:
  - required keys present;
  - URL-safe database and Redis passwords;
  - secrets at least 32 characters, and the two different;
  - bare host names.
- Values are single-quoted, so Compose never interpolates `$` (bcrypt hashes) or `&` (URLs).
- Rotating a secret means editing it in GitHub and redeploying the running SHA.
- No secret is ever in the repository, an image layer or a build argument. The optional Sentry auth token is a BuildKit secret.
- Each service receives only the variables it needs. For example, the worker never sees the JWT secret, and the one-off migrate/seed container gets only the database.

### Release procedure on the server (`infra/staging/bin/deploy.sh`)

The steps, in order:

1. pull all images;
2. start the databases;
3. `caddy validate`;
4. **safety backup** (`pg_dump`);
5. `prisma migrate deploy`;
6. optional seed (manual dispatch only);
7. `docker compose up --wait`, which uses each image's health check;
8. verify that `/health` reports the new SHA;
9. prune the images of everything except the current and previous release.

- **On failure**, the previous release's images are restored automatically. `release.env` records `IMAGE_TAG` and `PREVIOUS_TAG`, so `bin/deploy.sh --rollback` is a one-command rollback.
- **Migrations are not reverted.** They must be backward compatible (ADR-0005's expand → migrate → contract), and the pre-migration backup covers the rare destructive mistake.

### Backups

- A small image (`infra/backup`, based on `postgres:16-alpine` so `pg_dump` matches the server) runs `pg_dump --format=custom`:
  - daily at `BACKUP_TIME` (default 21:30 UTC, 03:00 IST);
  - before every deploy;
  - on demand.
- Each dump is checked with `pg_restore --list` before it is kept.
- **Retention:** 30 days locally, in `/opt/digimart/backups`, which is root-only.
- **Optional off-site copy** to any S3-compatible bucket (R2, B2, S3).
- **Optional heartbeat** (healthchecks.io), so a missed backup alerts.
- `bin/restore.sh` restores with a typed confirmation and a safety backup first, then applies newer migrations and clears cached pages.
- The runbook includes a quarterly restore drill.

### Observability

- **Logs.** The API and worker already log structured JSON (pino) with `service`, `env`, `version` and, for the API, `requestId`. Caddy logs JSON access lines. Docker rotates every container's log (5 × 20 MB). The runbook shows `jq` recipes for errors and for following a single request id.
- **Errors.** Sentry 11 (`@sentry/nestjs`, `@sentry/node`, `@sentry/nextjs`, pinned to 11.9.0) reports to two projects: backend (api and worker, tagged by `service`) and web (server, edge and browser).
  - **What is reported:**
    - API 5xx responses, tagged with the `requestId` that the client and the logs also see;
    - worker jobs, **only after their final retry**;
    - web request errors and the error boundary.
  - **Privacy:** `dataCollection` turns off user info, cookies, bodies, query strings and credential headers. A shared `scrubErrorEvent` removes them again before sending. There is no session replay, because buyers type contact details. Contact details and OTP codes must never reach a third party.
  - **Configuration:** with no DSN, Sentry is off (local development, tests, CI). A malformed DSN fails startup validation.
- **Uptime.** External monitors on `/ready` and `/api/health` (runbook step 13).

## Consequences

- **Cost.** About one small VPS plus free tiers (Sentry, healthchecks.io, R2's free storage).
- **Single point of failure.** One VPS is a single point of failure for staging, which is acceptable. Recovery is a new server, a deploy, then `restore.sh` from the off-site copy. The runbook describes it.
- **Deploy time.** The full CI suite runs again on every merge to `develop` (about 10 minutes) before the deploy. This is the price of never deploying untested code.
- **Brief downtime.** Containers are replaced in place, so a deploy has a few seconds of 502s. Zero-downtime (blue-green behind Caddy) is not worth it for staging; production revisits it.
- **Production** reuses this workflow pattern with a `production` environment (required reviewers), the `main` branch, managed PostgreSQL and promotion of the same api, worker and backup image SHAs, plus a production web build.
