# ADR-0005: Hosting, environments and delivery

- **Status:** Accepted. Staging is implemented as described in [ADR-0013](0013-staging-on-a-vps.md).
- **Date:** 2026-11-08
- **Hat:** DevOps engineer

## Context

We need cheap, simple operations at launch, a staging copy for QA and the Android team, and a path to scale without re-architecting. Traffic is India-centric.

## Decision

**Containers everywhere, managed data stores, Cloudflare at the edge.**

| Piece            | Choice                                                                                                                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Images           | Multi-stage Dockerfiles (`infra/docker/`): `turbo prune` → install → build → `pnpm deploy --prod` (api, worker) or Next.js `standalone` (web). Node 22 Alpine, non-root `node` user, `tini`, `HEALTHCHECK`. The API image also runs `prisma migrate deploy`. |
| Registry         | GitHub Container Registry, images tagged with the commit SHA (immutable).                                                                                                                                                                                    |
| Compute (launch) | One VPS in Mumbai (`ap-south-1`-equivalent region) running Docker Compose + Caddy (TLS) for staging, and a separate one for production. This is the cheapest way to start, and the same images move unchanged to a managed platform.                         |
| Compute (scale)  | AWS ECS Fargate in `ap-south-1` (or Google Cloud Run in `asia-south1`): api and worker as separate services that scale independently. Web stays a container, or moves to Vercel if edge rendering pays off.                                                  |
| Database         | Managed PostgreSQL 16 (AWS RDS / Neon / Supabase) with daily automated backups kept 30 days and point-in-time recovery. A restore runbook will live in `docs/runbooks/`, with the restore tested quarterly.                                                  |
| Redis            | Managed Redis 7 (Upstash or ElastiCache), TLS (`rediss://`).                                                                                                                                                                                                 |
| Edge             | Cloudflare DNS, CDN, WAF and DDoS protection in front of everything. Later, Cloudflare for SaaS handles seller custom domains (Phase 4 `DomainProvider`).                                                                                                    |
| Secrets          | GitHub Actions secrets for CI, and the platform secret manager (AWS Secrets Manager / Doppler) at runtime. Never in the repo or images. All variables are validated by Zod at boot.                                                                          |
| Observability    | pino JSON logs with `requestId` (in place), Sentry for api/worker/web, uptime checks on `/health`, metrics (request rate, latency, errors, queue depth), and alerts on error spikes, failed jobs and DB CPU (Phase 2).                                       |
| IaC              | Terraform once the provider is final (Phase 2).                                                                                                                                                                                                              |

**Environments**

| Env         | Domain                                                   | Deploys                                           | Data       |
| ----------- | -------------------------------------------------------- | ------------------------------------------------- | ---------- |
| development | localhost (`docker compose`)                             | manual                                            | local seed |
| staging     | `staging.digimart360.com`, `api.staging.digimart360.com` | every merge to `develop`                          | seed data  |
| production  | `digimart360.com`, `api.digimart360.com`                 | tagged release from `main`, after manual approval | live       |

Each environment has its own database, Redis, Cloudinary folder, OAuth client IDs, secrets and `APP_ENV`. `NODE_ENV` is `production` in both staging and production.

**Pipeline**

1. Pull request (Phase 0, in place): format, lint, typecheck, unit tests, build, OpenAPI drift check, migrations + API e2e against PostgreSQL/Redis service containers, and a Docker build of all three images.
2. Merge to `develop` (in place, ADR-0013): CI → push images `:sha` to GHCR → safety backup → `prisma migrate deploy` → deploy staging → smoke tests (`/ready`, versions, a homepage render).
3. Release (Phase 2): promote the **same** image digest to production after approval. The previous digest stays deployable, so rollback is one command. Migrations must be backward compatible with the previous release (expand → migrate → contract).

## Consequences

- Low cost at launch, and moving to ECS or Cloud Run later is a deployment change, not a code change.
- Because `NEXT_PUBLIC_*` values are baked in at build time, the web image is built per environment. Server-side variables are runtime-only.
- A single VPS is a single point of failure for that environment. This is acceptable for staging. Production moves to a managed platform before marketing launch, or the VPS gets a hot standby.
