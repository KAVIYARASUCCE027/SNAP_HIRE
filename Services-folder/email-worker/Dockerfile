# syntax=docker/dockerfile:1
#
# email-worker — Node.js / TypeScript RabbitMQ consumer (amqplib). No HTTP port, so this image
# has no EXPOSE and no health check. Build context: this directory.
#   docker build -t snaphire/email-worker .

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

COPY --chown=node:node package.json ./
COPY --from=deps --chown=node:node /build/node_modules ./node_modules
COPY --from=build --chown=node:node /build/dist ./dist

USER node

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/index.js"]
