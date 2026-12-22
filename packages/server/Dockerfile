# syntax=docker/dockerfile:1
#
# Production multi-stage Dockerfile for @webpulse/server (WebPulse Analytics API & Socket.IO).
# Build from the repository root so workspace packages and lockfile resolve cleanly:
#   docker build -f packages/server/Dockerfile -t webpulse-server .

FROM node:24-alpine AS builder

WORKDIR /app

# Copy root workspace manifests and lockfile
COPY package.json package-lock.json ./
COPY packages/server/package.json ./packages/server/package.json
COPY packages/status-worker/package.json ./packages/status-worker/package.json
COPY packages/status-web/package.json ./packages/status-web/package.json
COPY packages/tracker/package.json ./packages/tracker/package.json
COPY packages/web-v1/package.json ./packages/web-v1/package.json
COPY packages/web-v2/package.json ./packages/web-v2/package.json
COPY packages/marketing/package.json ./packages/marketing/package.json
COPY shared/constants/package.json ./shared/constants/package.json
COPY shared/types/package.json ./shared/types/package.json
COPY shared/utilities/package.json ./shared/utilities/package.json

# Install workspace dependencies required to build @webpulse/tracker (including esbuild)
RUN npm ci --workspace=@webpulse/tracker --workspace=webpulse-v1 --include-workspace-root

# Copy tracker & shared source and build standalone browser SDK + server bundle
COPY packages/tracker ./packages/tracker
COPY shared ./shared
RUN npm --workspace=@webpulse/tracker run build


FROM node:24-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Copy root workspace manifests and lockfile
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node packages/server/package.json ./packages/server/package.json
COPY --chown=node:node packages/status-worker/package.json ./packages/status-worker/package.json
COPY --chown=node:node packages/status-web/package.json ./packages/status-web/package.json
COPY --chown=node:node packages/web-v1/package.json ./packages/web-v1/package.json
COPY --chown=node:node packages/web-v2/package.json ./packages/web-v2/package.json
COPY --chown=node:node packages/marketing/package.json ./packages/marketing/package.json
COPY --chown=node:node packages/tracker/package.json ./packages/tracker/package.json
COPY --chown=node:node shared/constants/package.json ./shared/constants/package.json
COPY --chown=node:node shared/types/package.json ./shared/types/package.json
COPY --chown=node:node shared/utilities/package.json ./shared/utilities/package.json

# Install strictly production dependencies for server, tracker, and shared workspaces
RUN npm ci --omit=dev \
      --workspace=@webpulse/server \
      --workspace=@webpulse/tracker \
      --workspace=@webpulse/constants \
      --workspace=@webpulse/types \
      --workspace=@webpulse/utilities \
      --include-workspace-root \
    && npm cache clean --force

# Copy runtime sources and built @webpulse/tracker artifacts
COPY --chown=node:node packages/server/src ./packages/server/src
COPY --chown=node:node packages/server/scripts/start-community.mjs ./packages/server/scripts/start-community.mjs
COPY --chown=node:node packages/tracker/src ./packages/tracker/src
COPY --chown=node:node packages/tracker/README.md ./packages/tracker/README.md
COPY --chown=node:node --from=builder /app/packages/tracker/dist ./packages/tracker/dist
COPY --chown=node:node shared/constants/src ./shared/constants/src
COPY --chown=node:node shared/types/src ./shared/types/src
COPY --chown=node:node shared/utilities/src ./shared/utilities/src

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then((r) => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1))"

CMD ["node", "packages/server/src/server.js"]
