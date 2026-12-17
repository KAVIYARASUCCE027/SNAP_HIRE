#!/usr/bin/env bash
# Stop the SnapHire stack. Persistent data is never deleted by this script.
#
#   ./scripts/docker-down.sh                 stop and remove containers and networks
#   ./scripts/docker-down.sh auth-service    stop a single service (container is kept)
#
# Named volumes (RabbitMQ, Redis, Kafka, locally stored resumes) and images are left intact.
# This script deliberately has no option to remove volumes: `--volumes` / `-v` is rejected.
set -euo pipefail

# shellcheck source=scripts/docker-common.sh
source "$(dirname "${BASH_SOURCE[0]}")/docker-common.sh"

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  sed -n '2,8p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
fi

for arg in "$@"; do
  case "$arg" in
    -v|--volumes|--rmi|--rmi=*)
      die "'$arg' deletes data or images and is not supported here. Run docker compose directly if that is really intended."
      ;;
    -*)
      die "unknown option '$arg'. This script takes service names only."
      ;;
  esac
done

require_docker
require_env_file

if [ "$#" -gt 0 ]; then
  log "Stopping: $*"
  compose stop "$@"
else
  log "Stopping the SnapHire stack (volumes and images are kept)..."
  # --profile '*' so containers from every profile are stopped, whatever COMPOSE_PROFILES says now.
  compose --profile '*' down
fi

log "Done. Start again with ./scripts/docker-up.sh"
