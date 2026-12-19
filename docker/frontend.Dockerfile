FROM node:24-alpine
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node packages/server/package.json ./packages/server/package.json
COPY --chown=node:node packages/web-v1 ./packages/web-v1
COPY --chown=node:node packages/web-v2 ./packages/web-v2
COPY --chown=node:node packages/marketing ./packages/marketing
COPY --chown=node:node packages/tracker ./packages/tracker
COPY --chown=node:node shared ./shared
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node VERSION ./
RUN npm ci --no-audit --no-fund && npm --workspace=@webpulse/tracker run build
