#!/usr/bin/env bash
# Build SnapHire service images.
#
#   ./scripts/docker-build.sh                      build every image (all profiles)
#   ./scripts/docker-build.sh auth-service         build one service
#   ./scripts/docker-build.sh --no-cache ats-service
#   ./scripts/docker-build.sh --pull               also refresh the base images
#
# Any option is passed straight to `docker compose build`.
set -euo pipefail

# shellcheck source=scripts/docker-common.sh
source "$(dirname "${BASH_SOURCE[0]}")/docker-common.sh"

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  sed -n '2,9p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
fi

require_docker
require_env_file

# With no service named, build everything — including services whose profile is not currently
# enabled in COMPOSE_PROFILES — so enabling a profile later never needs a separate build.
has_service_arg=false
for arg in "$@"; do
  case "$arg" in
    -*) ;;
    *) has_service_arg=true ;;
  esac
done

if [ "$has_service_arg" = true ]; then
  log "Building: $*"
  compose build "$@"
else
  log "Building all SnapHire images (this takes a while the first time)..."
  compose --profile '*' build "$@"
fi

log ""
log "Build finished. Images referenced by the stack that exist locally:"
compose --profile '*' config --images | sort -u | while IFS= read -r image; do
  docker image ls --format '{{.Repository}}:{{.Tag}}  {{.Size}}' "$image" < /dev/null
done | sed 's/^/  /'
