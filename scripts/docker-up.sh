#!/usr/bin/env bash
# Start the SnapHire stack in the background.
#
#   ./scripts/docker-up.sh                 start (builds images that do not exist yet)
#   ./scripts/docker-up.sh --build         rebuild images first, then start
#   ./scripts/docker-up.sh --wait          block until every container is healthy
#   ./scripts/docker-up.sh auth-service    start or recreate a single service
#
# Any option is passed straight to `docker compose up -d`. Optional service groups are chosen
# with COMPOSE_PROFILES in .env (ai, proctoring).
set -euo pipefail

# shellcheck source=scripts/docker-common.sh
source "$(dirname "${BASH_SOURCE[0]}")/docker-common.sh"

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
fi

require_docker
require_env_file

# Fails here, with Compose's own message, if a required variable is missing from .env.
compose config --quiet || die "docker-compose.yml could not be resolved — fix the message above."

requested=""
for arg in "$@"; do
  case "$arg" in
    -*) ;;
    *) requested="$requested $arg" ;;
  esac
done

if [ -n "$requested" ]; then
  log "Starting (plus anything they depend on):$requested"
else
  active="$(compose config --services | sort | tr '\n' ' ')"
  all="$(compose --profile '*' config --services | sort)"
  skipped=""
  for service in $all; do
    case " $active " in
      *" $service "*) ;;
      *) skipped="$skipped $service" ;;
    esac
  done

  # shellcheck disable=SC2086  # word splitting of the service list is intended
  log "Starting:$(printf ' %s' $active)"
  if [ -n "$skipped" ]; then
    log "Not started (profile not enabled in COMPOSE_PROFILES):$skipped"
  fi
fi
log ""

compose up -d "$@"

log ""
log "Stack started. Containers take one to two minutes to report healthy."
log "  Status:  ./scripts/docker-status.sh"
log "  Logs:    ./scripts/docker-logs.sh [service]"
