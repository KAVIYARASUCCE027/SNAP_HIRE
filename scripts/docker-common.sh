#!/usr/bin/env bash
# Shared helpers for the docker-*.sh scripts. Sourced, not executed.

# Repository root = parent of this scripts/ directory, regardless of where the caller ran from.
SNAPHIRE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly SNAPHIRE_ROOT

log()  { printf '%s\n' "$*"; }
warn() { printf 'WARNING: %s\n' "$*" >&2; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

# Verifies Docker, the Compose v2 plugin and a reachable daemon, then moves to the repo root so
# Compose finds docker-compose.yml and .env (and honours COMPOSE_FILE / COMPOSE_PROFILES).
require_docker() {
  command -v docker >/dev/null 2>&1 \
    || die "docker is not installed or not on PATH. See docs/DOCKER_DEPLOYMENT.md (EC2 setup)."
  docker compose version >/dev/null 2>&1 \
    || die "the Docker Compose v2 plugin is missing ('docker compose version' failed)."
  docker info >/dev/null 2>&1 \
    || die "cannot reach the Docker daemon. Is it running, and is this user in the 'docker' group?"
  cd "$SNAPHIRE_ROOT" || die "cannot enter repository root: $SNAPHIRE_ROOT"
  [ -f docker-compose.yml ] || die "docker-compose.yml not found in $SNAPHIRE_ROOT"
}

# Compose reads .env itself; this only gives a clear message when it does not exist yet.
# Skipped when COMPOSE_ENV_FILES points Compose at a different env file.
require_env_file() {
  [ -n "${COMPOSE_ENV_FILES:-}" ] && return 0
  [ -f "$SNAPHIRE_ROOT/.env" ] \
    || die ".env not found. Create it first:  cp .env.example .env  (then fill in the secrets)."
}

# All Compose invocations go through here so they share the same project and files.
compose() {
  docker compose "$@"
}
