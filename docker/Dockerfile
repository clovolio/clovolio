# syntax=docker/dockerfile:1
# Clovolio: one image, one process, one port (doc 06 §12).
# Node 24 runs the server's TypeScript sources directly; only the web app is built.

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

# Workspace manifests first, so dependency layers cache across source changes.
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/config/package.json packages/config/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY examples/downstream-hello/package.json examples/downstream-hello/

# Build the web app.
FROM manifests AS build
# Native modules ship prebuilt binaries, so install scripts stay off (supply-chain allowlist).
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY packages packages
COPY apps/web apps/web
COPY apps/server/openapi.json apps/server/
RUN pnpm --filter @clovolio/web paraglide && pnpm --filter @clovolio/web build

# Production dependencies of the server only.
FROM manifests AS deps
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter @clovolio/server...

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATABASE_URL=file:/data/clovolio.db \
    WEB_ROOT=/app/apps/web/dist
WORKDIR /app
RUN groupadd --system clovolio && useradd --system --gid clovolio --home-dir /app clovolio \
    && mkdir -p /data && chown clovolio:clovolio /data \
    && printf '#!/bin/sh\nexec node /app/apps/server/src/cli.ts "$@"\n' > /usr/local/bin/clovolio \
    && chmod 755 /usr/local/bin/clovolio
COPY --from=deps /app /app
COPY packages/core/src packages/core/src
COPY packages/db/src packages/db/src
COPY apps/server/src apps/server/src
COPY --from=build /app/apps/web/dist apps/web/dist
COPY LICENSE ./
USER clovolio
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health/liveness').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# main.ts runs migrations, then starts the server.
CMD ["node", "apps/server/src/main.ts"]
