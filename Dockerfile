# syntax=docker/dockerfile:1
#
# Clearfile web app as ONE long-running container. The store is in memory (docs/decisions/0003), so
# run exactly one copy of this image. See docs/deploy.md and docs/decisions/0010-one-container.md.
#
#   docker build -t clearfile-web:local .
#   docker run --rm -p 3000:3000 -e AUTH_MODE=off clearfile-web:local

# Debian (glibc), not Alpine (musl): the native @napi-rs/canvas used to draw scanned pages needs glibc.
ARG NODE_IMAGE=node:26.15-bookworm-slim

# ---- build: install with the lockfile, then build the standalone server ----
FROM ${NODE_IMAGE} AS build
# Node 26 no longer ships corepack, so pnpm is installed at the version the repo pins.
RUN npm install --global pnpm@10.17.1
WORKDIR /repo

# Manifests first, so the install layer is reused when only source files change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/ai/package.json packages/ai/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/docs/package.json packages/docs/
COPY packages/fixtures/package.json packages/fixtures/
COPY packages/mail/package.json packages/mail/
COPY packages/rules/package.json packages/rules/
COPY packages/ui/package.json packages/ui/
COPY packages/workflows/package.json packages/workflows/
RUN pnpm install --frozen-lockfile

COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @clearfile/web build
# The app has no public folder today. Make sure the copy below works if one is added.
RUN mkdir -p apps/web/public
# pnpm installs the musl (Alpine) native files next to the glibc ones. This image is glibc, so drop them.
RUN find apps/web/.next/standalone/node_modules/.pnpm -maxdepth 1 -name '*musl*' -exec rm -rf {} +

# ---- runtime: only the standalone server, the static files and public ----
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    AUTH_MODE=password
WORKDIR /app

COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public

# The official image already has this unprivileged user (uid 1000).
USER node
EXPOSE 3000

# No curl in this image, so the check uses node. It talks to the server on this machine only.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

CMD ["node", "apps/web/server.js"]
