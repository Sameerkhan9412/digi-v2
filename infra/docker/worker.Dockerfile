# syntax=docker/dockerfile:1.7
# Digimart 360 worker image (BullMQ processors). Build from the repo root:
#   docker build -f infra/docker/worker.Dockerfile -t digimart360/worker .

ARG NODE_IMAGE=node:22-alpine

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH TURBO_TELEMETRY_DISABLED=1
RUN apk add --no-cache libc6-compat openssl \
 && npm install -g pnpm@10.34.9 turbo@2.11.10 --no-fund --no-audit
WORKDIR /repo

FROM base AS pruner
COPY . .
RUN turbo prune @digimart/worker --docker

FROM base AS builder
COPY --from=pruner /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
# The Prisma schema lives in apps/api (not part of the worker prune). Prisma finds its own install
# through the package.json beside the schema, so the worker gets its own copy (scripts/db-generate.mjs).
COPY --from=pruner /repo/apps/api/prisma/schema.prisma /repo/apps/worker/prisma/schema.prisma
RUN turbo run build --filter=@digimart/worker
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm --filter @digimart/worker deploy --prod --legacy /out
RUN mkdir -p /out/prisma && cp /repo/apps/worker/prisma/schema.prisma /out/prisma/schema.prisma \
 && cd /out && node_modules/.bin/prisma generate --schema prisma/schema.prisma

FROM ${NODE_IMAGE} AS runner
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=${APP_VERSION} WORKER_PORT=4001
RUN apk add --no-cache openssl tini
WORKDIR /app
COPY --from=builder --chown=node:node /out ./
USER node
EXPOSE 4001
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4001/health > /dev/null || exit 1
# tini forwards SIGTERM so BullMQ can finish in-flight jobs before exit.
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
