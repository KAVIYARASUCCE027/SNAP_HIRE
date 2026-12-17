#!/usr/bin/env bash
# Runs assessment-service's real-MongoDB integration tests against a genuine, ephemeral,
# single-node replica set — started and torn down here via the plain `docker` CLI rather than the
# Testcontainers library.
#
# Why not Testcontainers, given it's the standard tool for this exact job: on this project's
# Windows development machine, Testcontainers' Java Docker client (docker-java) cannot complete
# its handshake with Docker Desktop's npipe API (verified across three named pipes and two
# docker-java versions — see AssessmentAssignmentTransactionIT's class Javadoc for the full
# diagnosis), while the plain `docker` CLI this script uses works throughout. If a future
# environment fixes that incompatibility, this script could be replaced by Testcontainers'
# @Container/@DynamicPropertySource annotations directly on the test class with no change to the
# test logic itself — only how the replica set is started.
#
# A single-node replica set is used (not a real multi-node cluster) because that is the minimum
# topology MongoDB requires for multi-document transaction support — sufficient to prove the
# atomicity behavior AssessmentAssignmentService depends on, matching MongoTopologyValidator's own
# startup check.
#
# Usage: scripts/run-integration-tests.sh [maven -Dtest=... value]
#   Defaults to AssessmentAssignmentTransactionIT if no argument is given.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CONTAINER_NAME="assessment-it-mongo"
MONGO_PORT="27118"
TEST_FILTER="${1:-AssessmentAssignmentTransactionIT}"
MONGO_URI="mongodb://localhost:${MONGO_PORT}/assessment_it?replicaSet=rs0"

cleanup() {
  echo "[run-integration-tests] Tearing down ${CONTAINER_NAME}..."
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
}
# Runs on normal exit AND on failure (set -e), so a failed test run or a Ctrl-C never leaves the
# ephemeral container behind.
trap cleanup EXIT

echo "[run-integration-tests] Removing any leftover ${CONTAINER_NAME} from a previous run..."
docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

echo "[run-integration-tests] Starting ${CONTAINER_NAME} on port ${MONGO_PORT}..."
# --port must match the host-mapped port: mongod's own self-recognition check during rs.initiate()
# requires the advertised member host:port to be exactly what the server itself is bound to, and
# Docker's port mapping is invisible to the process inside the container.
docker run -d --name "$CONTAINER_NAME" -p "${MONGO_PORT}:${MONGO_PORT}" mongo:7.0 \
  --replSet rs0 --bind_ip_all --port "$MONGO_PORT" >/dev/null

echo "[run-integration-tests] Waiting for mongod to accept connections..."
for i in $(seq 1 30); do
  if docker exec "$CONTAINER_NAME" mongosh --port "$MONGO_PORT" --quiet --eval 'db.runCommand({ping:1})' >/dev/null 2>&1; then
    break
  fi
  if [ "$i" -eq 30 ]; then
    echo "[run-integration-tests] mongod never became ready" >&2
    docker logs "$CONTAINER_NAME" --tail 50 >&2
    exit 1
  fi
  sleep 1
done

echo "[run-integration-tests] Initiating single-node replica set rs0..."
docker exec "$CONTAINER_NAME" mongosh --port "$MONGO_PORT" --quiet --eval \
  "rs.initiate({_id: 'rs0', members: [{_id: 0, host: 'localhost:${MONGO_PORT}'}]})" >/dev/null

echo "[run-integration-tests] Waiting for PRIMARY..."
for i in $(seq 1 30); do
  state="$(docker exec "$CONTAINER_NAME" mongosh --port "$MONGO_PORT" --quiet --eval 'rs.status().myState' 2>/dev/null || true)"
  if [ "$state" = "1" ]; then
    break
  fi
  if [ "$i" -eq 30 ]; then
    echo "[run-integration-tests] replica set never reached PRIMARY" >&2
    docker exec "$CONTAINER_NAME" mongosh --port "$MONGO_PORT" --quiet --eval 'rs.status()' >&2 || true
    exit 1
  fi
  sleep 1
done
echo "[run-integration-tests] Replica set ready at ${MONGO_URI}"

cd "$SERVICE_DIR"
echo "[run-integration-tests] Running mvn test -Dtest=${TEST_FILTER} against the real replica set..."
mvn -o test -Dtest="$TEST_FILTER" -Dit.mongo.uri="$MONGO_URI"
