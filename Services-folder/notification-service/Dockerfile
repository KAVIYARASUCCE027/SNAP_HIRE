# syntax=docker/dockerfile:1
#
# notification-service — Node.js / TypeScript (Express 5, socket.io, amqplib, kafkajs, mongoose).
# Build context: this directory.
#   docker build -t snaphire/notification-service .
#
# Node 24 matches the version this service is run with in local development. The image runs the
# compiled JavaScript (tsc -> dist/), not the ts-node loader the `npm start` dev script uses.

# ---- Stage 1: compile TypeScript -------------------------------------------------------------
FROM node:24-bookworm-slim AS build
WORKDIR /build

COPY package.json package-lock.json ./
RUN --mount=type=cache,id=snaphire-npm,target=/root/.npm \
    npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- Stage 2: production dependencies only ---------------------------------------------------
FROM node:24-bookworm-slim AS deps
WORKDIR /build

COPY package.json package-lock.json ./
RUN --mount=type=cache,id=snaphire-npm,target=/root/.npm \
    npm ci --omit=dev

# ---- Stage 3: runtime ------------------------------------------------------------------------
FROM node:24-bookworm-slim AS runtime

# tini is PID 1 so SIGTERM from `docker stop` reaches Node (Node as PID 1 ignores signals it has
# no handler for, which would turn every stop into a 10-second wait followed by SIGKILL).
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
WORKDIR /app

# package.json is required at runtime: its "type": "module" is what makes dist/*.js load as ESM.
COPY --chown=node:node package.json ./
COPY --from=deps --chown=node:node /build/node_modules ./node_modules
COPY --from=build --chown=node:node /build/dist ./dist

USER node
EXPOSE 8087

# server.ts only starts listening after MongoDB and RabbitMQ are connected, so a 200 from
# /health means the service is ready. Node's built-in fetch is used; no curl in this image.
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:8087/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/server.js"]
