# One image for all three services (same idea as Junkyard Gold's single image):
#   web       →  node db/migrate.js && node db/seed.js && node web/apps/web/server.js   (default)
#   realtime  →  node realtime/dist/index.js
#   worker    →  node worker/dist/index.js
FROM node:22-bookworm-slim AS base
RUN corepack enable && corepack prepare pnpm@11.12.0 --activate
WORKDIR /repo

# ---- install (cached until a package.json or the lockfile changes)
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY apps/realtime/package.json apps/realtime/
COPY apps/worker/package.json apps/worker/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY packages/tokens/package.json packages/tokens/
RUN pnpm install --frozen-lockfile

# ---- build
FROM deps AS build
COPY . .
# Build-time placeholders only (the real values come from the VPS .env at runtime).
ENV NEXT_TELEMETRY_DISABLED=1 \
    DATABASE_URL=postgres://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build-time-placeholder-not-a-secret
RUN pnpm --filter @connect/db build \
 && pnpm --filter @connect/realtime build \
 && pnpm --filter @connect/worker build \
 && pnpm --filter @connect/web build
# Production-only node_modules for the two Node services
RUN pnpm --filter @connect/realtime deploy --prod --legacy /out/realtime \
 && pnpm --filter @connect/worker deploy --prod --legacy /out/worker \
 && cp -r apps/realtime/dist /out/realtime/dist \
 && cp -r apps/worker/dist /out/worker/dist

# ---- runtime
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 MIGRATIONS_DIR=/app/db/drizzle FILES_DIR=/data/files
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./web
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./web/apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./web/apps/web/public
COPY --from=build --chown=node:node /out/realtime ./realtime
COPY --from=build --chown=node:node /out/worker ./worker
COPY --from=build --chown=node:node /repo/packages/db/dist ./db
COPY --from=build --chown=node:node /repo/packages/db/drizzle ./db/drizzle
RUN mkdir -p /data/files && chown -R node:node /data
USER node
EXPOSE 3000 4001
CMD ["sh", "-c", "node db/migrate.js && node db/seed.js && exec node web/apps/web/server.js"]
