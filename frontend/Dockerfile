# syntax=docker/dockerfile:1
#
# frontend — the React (Vite) web app, served by Caddy, which also forwards /api/* and /ws/* to
# gateway-service. That makes Caddy the one public address of the whole application: the browser
# talks to a single origin (no CORS between site and API, the login cookie stays first-party), and
# with a domain name in SITE_ADDRESS Caddy fetches and renews an HTTPS certificate by itself.
# Build context: this directory.
#   docker build -t snaphire/frontend .
#
# Runs in docker-compose.yml as the "web" service (profile "web"); see the Caddyfile next to this.

# ---- Stage 1: build the static site ----------------------------------------------------------
FROM node:24-bookworm-slim AS build
WORKDIR /build

COPY package.json package-lock.json ./
RUN --mount=type=cache,id=snaphire-npm,target=/root/.npm \
    npm ci

COPY index.html tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts ./
COPY public ./public
COPY src ./src

# Relative by default: the API is reached through this same address (Caddy forwards it), so one
# image works for any IP or domain. Pass an absolute URL only to point at an API elsewhere.
ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
# `npm run build` type-checks (tsc -b) before bundling, so a broken frontend fails the image build.
RUN npm run build

# ---- Stage 2: serve it ---------------------------------------------------------------------------
FROM caddy:2.10-alpine AS runtime

COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /build/dist /srv

# 80/443: the site (443 only once SITE_ADDRESS is a domain). 2080: health check, not published.
EXPOSE 80 443

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:2080/healthz"]
