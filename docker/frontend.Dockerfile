FROM node:24-alpine
WORKDIR /app
RUN chown node:node /app
USER node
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
# Cache dependencies independently of source edits. Bound only the install process.
RUN NODE_OPTIONS=--max-old-space-size=512 npm ci --maxsockets=4 --no-audit --no-fund \
    --workspace=webpulse-v1 --workspace=webpulse-v2 --workspace=webpulse-marketing \
    --workspace=@webpulse/tracker --include-workspace-root \
    && npm cache clean --force
COPY --chown=node:node packages/web-v1 ./packages/web-v1
COPY --chown=node:node packages/web-v2 ./packages/web-v2
COPY --chown=node:node packages/marketing ./packages/marketing
COPY --chown=node:node packages/tracker ./packages/tracker
COPY --chown=node:node shared ./shared
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node VERSION ./
RUN npm --workspace=@webpulse/tracker run build
