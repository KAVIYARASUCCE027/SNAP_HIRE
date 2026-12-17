#!/usr/bin/env bash
# Show container logs.
#
#   ./scripts/docker-logs.sh                       follow all services (last 100 lines each)
#   ./scripts/docker-logs.sh auth-service          follow one service
#   ./scripts/docker-logs.sh gateway-service auth-service
#   ./scripts/docker-logs.sh --tail 500 --no-follow resume-service
#   ./scripts/docker-logs.sh --since 15m assessment-service
#
# Options:  --tail N (default 100)   --since DURATION   --no-follow   -t/--timestamps
set -euo pipefail

# shellcheck source=scripts/docker-common.sh
source "$(dirname "${BASH_SOURCE[0]}")/docker-common.sh"

tail_lines=100
follow=true
extra=()
services=()

while [ "$#" -gt 0 ]; do
  case "$1" in
    -h|--help)
      sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    --tail)
      [ "$#" -ge 2 ] || die "--tail needs a number"
      tail_lines="$2"; shift 2
      ;;
    --since)
      [ "$#" -ge 2 ] || die "--since needs a duration such as 15m or 2h"
      extra+=(--since "$2"); shift 2
      ;;
    --no-follow)
      follow=false; shift
      ;;
    -t|--timestamps)
      extra+=(--timestamps); shift
      ;;
    -*)
      die "unknown option '$1' (see --help)"
      ;;
    *)
      services+=("$1"); shift
      ;;
  esac
done

require_docker
require_env_file

if [ "${#services[@]}" -gt 0 ]; then
  known="$(compose --profile '*' config --services)"
  for service in "${services[@]}"; do
    printf '%s\n' "$known" | grep -qx -- "$service" \
      || die "unknown service '$service'. Available: $(printf '%s' "$known" | sort | tr '\n' ' ')"
  done
fi

args=(--tail "$tail_lines")
[ "$follow" = true ] && args+=(--follow)

# --profile '*' so logs of optional services are reachable whatever COMPOSE_PROFILES says now.
compose --profile '*' logs "${args[@]}" ${extra[@]+"${extra[@]}"} ${services[@]+"${services[@]}"}
