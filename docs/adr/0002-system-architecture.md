# ADR-0002: System architecture: API-first modular monolith

- **Status:** Accepted
- **Date:** 2026-11-08
- **Hat:** System architect

## Context

Digimart 360 has three kinds of client: the Next.js web app (now), an Android app (Phase 6) and seller white-label sites (Phase 4). The Android app must ship **without backend changes**. The team is small, so operating many services would cost more than it returns at launch.

## Decision

1. **One standalone REST API** (NestJS 11, Node 22) is the only owner of business rules and data. Clients never read the database. Every mutation checks role and ownership in the API.
2. **Modular monolith.** One deployable split into Nest modules (auth, users, companies, catalog, search, leads, quotations, messaging, notifications, media, cms, admin, sites). Modules call each other through exported services, never through each other's tables, so any module can be extracted into its own service later.
3. **API-first contract.** Endpoints are declared with `@nestjs/swagger` decorators. The spec is exported to `packages/api-client/openapi.json`, which is committed. The TypeScript client is generated from it (`openapi-typescript` + `openapi-fetch`), and the Android team generates a Kotlin client from the same file. CI fails if the committed spec is stale.
4. **Stable wire format.**
   - Base path `/api/v1` (URI versioning). Breaking changes go to `v2`, and `v1` stays up until Android users have updated.
   - Success: `{ "data": ..., "meta": { ... } }`. Error: `{ "error": { "code", "message", "details" }, "requestId" }`.
   - Error codes are stable strings (`packages/shared` `ERROR_CODES`).
   - `x-request-id` is accepted from callers (or minted), logged with every line and echoed back.
   - Cursor pagination (`limit` ≤ 50) on every list.
   - Probes `/health` (liveness) and `/ready` (PostgreSQL + Redis) sit outside the versioned prefix.
5. **Stateless API.** Auth is by bearer token (ADR-0004). Shared state lives in PostgreSQL (Prisma) and Redis, so API replicas scale horizontally behind a load balancer.
6. **Background work in a separate worker** (BullMQ on Redis): email/OTP, lead matching, notifications, media cleanup and sitemaps. The API only enqueues. Default policy: 5 attempts with exponential backoff, and `UnrecoverableError` for jobs that can never succeed.
7. **Search behind an interface.** `SearchService` uses PostgreSQL full-text + trigram in Phase 1 and is swapped for Meilisearch in Phase 5 without changing callers.

## Consequences

- One codebase and one deploy to run. Module boundaries are a code-review rule, not a network boundary, so reviewers must reject cross-module table access.
- The OpenAPI spec is a build artefact under version control: every API change shows up as a spec diff in the PR, which is useful for the Android team.
- The worker shares code with the API through `packages/shared`. If server-only code (Prisma access, mailers) needs sharing, extract a `packages/server-core` package rather than importing across apps.
- Phase 0 has no models yet; `apps/api/prisma/schema.prisma` only holds the datasource. The full schema lands in Phase 1a.
