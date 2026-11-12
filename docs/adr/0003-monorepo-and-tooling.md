# ADR-0003: Monorepo layout and tooling

- **Status:** Accepted
- **Date:** 2026-11-08
- **Hat:** Software engineer + DevOps engineer

## Context

The API, worker and web app share types, validation schemas, constants and design tokens. Changes to an endpoint should update its client in the same pull request.

## Decision

**pnpm workspaces + Turborepo** in one repository:

```
apps/api          NestJS REST API                     (CommonJS, nest build)
apps/worker       NestJS + BullMQ processors           (CommonJS, nest build)
apps/web          Next.js 15 App Router                (standalone output)
packages/shared   Zod env helpers, envelope types, error codes, constants, formatINR (CommonJS, tsc)
packages/api-client  openapi.json + generated types + createApiClient (ESM, tsc)
packages/ui       design tokens, theme.css, components from Phase 1a (ESM, tsc)
packages/config   tsconfig / ESLint / Prettier presets
infra/            docker-compose, Dockerfiles, nginx
```

- Internal packages compile to `dist/` with plain `tsc` (no extra bundler). Turborepo builds them before their dependants (`dependsOn: ["^build"]`) and caches the results.
- Pinned versions follow the brief: **NestJS 11, Next.js 15, React 19, Node 22 LTS (`.nvmrc`), TypeScript 5.9**. Newer majors (Nest 12, Next 16, TS 7) exist, but upgrading is a separate, deliberate decision.
- **Prisma 6** (`prisma-client-js`), not 7: Prisma 7 requires driver adapters and `prisma.config.ts`, which adds risk without benefit at this stage. We'll revisit when Prisma 6 nears end of support.
- **Zod 4** for env validation now, and for request DTOs from Phase 1a (shared by API and web forms).
- **Testing:** Jest + ts-jest + Supertest for the Nest apps (decorator metadata works without extra setup), Vitest for packages and web, Playwright for web flows (from Phase 1a).
- **Quality gates:** ESLint 9 flat config with type-aware `typescript-eslint`, Prettier, Husky pre-commit (lint-staged Prettier, then `turbo lint typecheck`), and commitlint for Conventional Commits.
- **Env vars** are validated with Zod at startup in every app, which fails fast with a list of the bad variables (values never printed).

Dependencies added that are not named in the brief's tech-stack table, all supporting it: `turbo`, `openapi-typescript`, `openapi-fetch`, `nestjs-pino`/`pino-http`/`pino-pretty`, `helmet`, `ioredis`, `jest`/`ts-jest`/`supertest`, `vitest`, `tsx`, `husky`/`lint-staged`/`@commitlint/*`, `@tailwindcss/postcss`.

## Consequences

- One `pnpm install`, one lockfile, one CI pipeline. `turbo prune` lets each Dockerfile copy only what its app needs.
- `dist/` of internal packages must exist before apps typecheck. Turborepo handles this, but a fresh clone needs `pnpm build` (or `pnpm dev`, which builds dependencies first).
- The worker and API both depend on Nest; their versions must move together.
