#!/usr/bin/env bash
# Show the state and health of every SnapHire container, plus the gateway's own health check.
#
#   ./scripts/docker-status.sh            containers, health, gateway check
#   ./scripts/docker-status.sh --stats    also show a one-off CPU / memory snapshot
#
# Exit code: 0 when every expected service is running and none is unhealthy, 1 otherwise —
# so it can be used from cron or a monitoring check.
set -euo pipefail

# shellcheck source=scripts/docker-common.sh
source "$(dirname "${BASH_SOURCE[0]}")/docker-common.sh"

# Jobs that are supposed to run once and exit 0 (see docker-compose.yml).
readonly ONE_SHOT_SERVICES=" kafka-init "

show_stats=false
case "${1:-}" in
  -h|--help)
    sed -n '2,8p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  --stats) show_stats=true ;;
  "") ;;
  *) die "unknown option '$1' (see --help)" ;;
esac

require_docker
require_env_file

# One line per existing container, across every profile: service|state|exit code|health|status
snapshot="$(compose --profile '*' ps --all \
  --format '{{.Service}}|{{.State}}|{{.ExitCode}}|{{.Health}}|{{.Status}}' | sort)"

log "=== Containers ==="
printf '%-24s %-11s %-10s %s\n' "SERVICE" "STATE" "HEALTH" "STATUS"
if [ -z "$snapshot" ]; then
  log "(no containers — start the stack with ./scripts/docker-up.sh)"
else
  while IFS='|' read -r service state _exit health status; do
    printf '%-24s %-11s %-10s %s\n' "$service" "$state" "${health:--}" "$status"
  done <<< "$snapshot"
fi

problems=0
not_running=""
unhealthy=""
starting=""

# Check every service the current COMPOSE_PROFILES selection expects to exist.
for service in $(compose config --services | sort); do
  line="$(printf '%s\n' "$snapshot" | grep -m1 "^${service}|" || true)"
  if [ -z "$line" ]; then
    not_running="$not_running $service(not-created)"
    continue
  fi
  IFS='|' read -r _service state exit_code health _status <<< "$line"

  case "$ONE_SHOT_SERVICES" in
    *" $service "*)
      if [ "$state" = "exited" ] && [ "$exit_code" = "0" ]; then continue; fi
      if [ "$state" = "running" ]; then starting="$starting $service"; continue; fi
      not_running="$not_running $service(exit-$exit_code)"
      continue
      ;;
  esac

  if [ "$state" != "running" ]; then
    not_running="$not_running $service($state)"
  elif [ "$health" = "unhealthy" ]; then
    unhealthy="$unhealthy $service"
  elif [ "$health" = "starting" ]; then
    starting="$starting $service"
  fi
done

log ""
if [ -n "$not_running" ]; then warn "not running:$not_running"; problems=1; fi
if [ -n "$unhealthy" ];   then warn "unhealthy:$unhealthy"; problems=1; fi
if [ -n "$starting" ];    then log "Still starting (not a failure yet):$starting"; fi

log "=== Gateway ==="
# Asked from inside the container, so this works whatever address/port the gateway is published on.
if gateway_health="$(compose exec -T gateway-service curl --fail --silent --show-error --max-time 5 \
     http://127.0.0.1:8080/actuator/health 2>/dev/null)"; then
  # First "status" in the actuator response is the overall one.
  log "gateway /actuator/health: $(printf '%s' "$gateway_health" | grep -o '"status":"[A-Z_]*"' | head -n 1)"
else
  warn "gateway health check failed (container not running, or still starting)"
  problems=1
fi

if [ "$show_stats" = true ]; then
  log ""
  log "=== Resource usage ==="
  ids="$(compose --profile '*' ps --quiet)"
  if [ -n "$ids" ]; then
    # shellcheck disable=SC2086  # one argument per container id is intended
    docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}' $ids
  else
    log "(no running containers)"
  fi
fi

log ""
if [ "$problems" -eq 0 ]; then
  log "OK: all expected services are running and none is unhealthy."
else
  log "Problems found. Inspect with:  ./scripts/docker-logs.sh <service>"
fi
exit "$problems"
