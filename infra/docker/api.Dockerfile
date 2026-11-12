# syntax=docker/dockerfile:1.7
# Digimart 360 API image. Build from the repo root:
#   docker build -f infra/docker/api.Dockerfile --build-arg APP_VERSION=$(git rev-parse --short HEAD) -t digimart360/api .
# The same image runs migrations (`node_modules/.bin/prisma migrate deploy`), the compiled seed
# (`node dist/seed/prisma/seed.js`) and the first-admin CLI (`node dist/cli/create-admin.js`).

ARG NODE_IMAGE=node:22-alpine

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH TURBO_TELEMETRY_DISABLED=1
RUN apk add --no-cache libc6-compat openssl \
 && npm install -g pnpm@10.34.9 turbo@2.11.10 --no-fund --no-audit
WORKDIR /repo

# 1. Keep only the files the api needs (better layer caching).
FROM base AS pruner
COPY . .
RUN turbo prune @digimart/api --docker

# 2. Install, build, and assemble a production-only node_modules.
FROM base AS builder
COPY --from=pruner /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
RUN turbo run build --filter=@digimart/api
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm --filter @digimart/api deploy --prod --legacy /out \
 && cd /out && node_modules/.bin/prisma generate --schema prisma/schema.prisma

# 3. Minimal runtime.
FROM ${NODE_IMAGE} AS runner
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=${APP_VERSION} PORT=4000
RUN apk add --no-cache openssl tini
WORKDIR /app
COPY --from=builder --chown=node:node /out ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health > /dev/null || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
