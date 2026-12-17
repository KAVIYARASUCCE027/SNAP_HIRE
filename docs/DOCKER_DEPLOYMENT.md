# SnapHire — Docker Deployment Guide

How the SnapHire backend is containerised, how to run it locally with Docker, and how to deploy
it to a single AWS EC2 instance.

Everything here was derived from the code in this repository. Section 14 lists exactly what was
executed and what could not be, and section 15 lists the known limitations.

**Contents**

1. [At a glance](#1-at-a-glance)
2. [Architecture and container communication](#2-architecture-and-container-communication)
3. [Services, technologies and Dockerfiles](#3-services-technologies-and-dockerfiles)
4. [Build strategy](#4-build-strategy)
5. [Configuration and secrets](#5-configuration-and-secrets)
6. [External dependencies](#6-external-dependencies)
7. [Running locally](#7-running-locally)
8. [Logs, troubleshooting and updates](#8-logs-troubleshooting-and-updates)
9. [Deploying to AWS EC2](#9-deploying-to-aws-ec2)
10. [Security groups](#10-security-groups)
11. [HTTPS and a domain](#11-https-and-a-domain)
12. [Persistent data and backups](#12-persistent-data-and-backups)
13. [Using AWS-managed services](#13-using-aws-managed-services)
14. [What was tested](#14-what-was-tested)
15. [Known limitations and security notes](#15-known-limitations-and-security-notes)
16. [Common errors](#16-common-errors)

---

## 1. At a glance

| | |
|---|---|
| Compose file | `docker-compose.yml` (project name `snaphire`) |
| Start | `./scripts/docker-up.sh` |
| Public entry point | gateway-service, port 8080 — the only published port |
| Database | MongoDB Atlas (external, unchanged). No MongoDB container in the default stack |
| In containers | RabbitMQ always; Redis with profile `ai`; Kafka with profile `proctoring`; the web app + HTTPS (Caddy) with profile `web` |
| Recommended EC2 size | 4 vCPU / 16 GB RAM (x86_64), 40 GB gp3 disk, for the full stack |

`docker-compose.dev.yml` and `run-dev.ps1` are untouched and keep working: that workflow runs
the services on the host and only Redis/RabbitMQ/Kafka in Docker. The two setups use different
project names, container names and volumes.

---

## 2. Architecture and container communication

```
                     Internet / frontend
                            |
                 (optional TLS proxy or ALB)
                            |
                   +------------------+
   published :8080 | gateway-service  |  JWT check, CORS, routing
                   +--------+---------+
                            |  network "backend" (bridge)
   +--------+--------+------+-----+----------+-----------+-----------+
   |        |        |            |          |           |           |
 auth     user   candidate   recruiter     job      application  interview
 :9081    :8082    :8083       :8091      :8084       :8085        :8086
   |        |        |            |          |           |           |
 resume  assessment  notification   ats    ai*   proctoring*
 :8088     :8093        :8087      :8092  :8089    :8094 (no gateway route)
                            |
                            |  network "data" (bridge, internal: no route outside Docker)
              +-------------+--------------+----------------+
              |                            |                |
          rabbitmq :5672              redis* :6379     kafka* :9092
                                                       kafka-init* (one-shot)

 * optional, started by a Compose profile          email-worker sits on "data" only
 MongoDB Atlas, Amazon S3 and the AI provider are reached over the internet from "backend".
```

**Networks**

- `backend` — the gateway and every application container. Outbound internet access (Atlas, S3,
  AI provider). Nothing here is published except the gateway's port.
- `data` — RabbitMQ, Redis, Kafka, plus the services that use them. Declared `internal: true`,
  so the brokers have no route to or from anything outside Docker.

**Addressing.** There is no service registry in this project (no Eureka/Consul). Every service
finds its peers through URL environment variables, which all default to `localhost` in the
source. `docker-compose.yml` sets each of them to the Compose service name, for example
`JOB_SERVICE_URL=http://job-service:8084`. The gateway's routes in
`gateway-service/src/main/resources/application.yml` are unchanged; only their targets are
supplied by environment.

**Who calls whom (HTTP)**

| Caller | Calls |
|---|---|
| gateway-service | every service except proctoring-service and email-worker |
| application-service | job-service, user-service |
| interview-service | application-service |
| assessment-service | application-service, job-service, proctoring-service |
| resume-service | ats-service |
| ats-service | resume-service, job-service, application-service |
| ai-service | job-service, resume-service |

These calls are made lazily at request time, so they are not expressed as `depends_on`
(resume-service and ats-service call each other, which could not be ordered anyway).

**Messaging**

- RabbitMQ: publishers are job, application, interview, resume, assessment (outbox pattern) and
  ats. Consumers are notification-service, email-worker, ats-service, application-service and
  ai-service.
- Kafka: one topic, `proctoring.events`. Producer assessment-service, consumer
  notification-service. See `docs/architecture/kafka-topology.md`.

**Authentication.** Every service validates the same HMAC JWT using `JWT_SECRET`. The gateway
validates the token and forwards it; each service validates it again. Service-to-service calls
(resume→ats, ats→others, assessment→proctoring) mint a short-lived system token from the same
secret. Nothing about this changed; the containers just all receive the same `JWT_SECRET`.

**Startup order.** `depends_on` with health conditions covers only what a service needs to boot:

- RabbitMQ healthy → job, application, interview, resume, assessment, notification, email-worker,
  ats, ai
- Redis healthy → ai-service
- Kafka healthy → `kafka-init` creates the topic → notification-service, assessment-service
  (only when the `proctoring` profile is active)

Startup order is not the recovery mechanism. See section 8 for how each service behaves when a
dependency disappears.

---

## 3. Services, technologies and Dockerfiles

Every image is built from its own directory. Build context = the service directory; each has a
`Dockerfile` and an allowlist `.dockerignore` next to it.

| Service | Technology (verified from source) | Port | Health check | Memory limit | Idle RSS measured |
|---|---|---|---|---|---|
| gateway-service | Spring Cloud Gateway (WebFlux), Spring Boot 3.4.1, Java 21 | 8080 | `/actuator/health` | 512m | 271 MiB |
| auth-service | Spring Boot 4.1.1, Java 21 | 9081 | `/actuator/health` | 640m | 229 MiB |
| user-service | Spring Boot 4.1.1, Java 21 | 8082 | `/actuator/health` | 640m | 227 MiB |
| candidate-service | Spring Boot 4.1.1, Java 21 | 8083 | `/actuator/health` | 640m | 218 MiB |
| recruiter-service | Spring Boot 4.1.1, Java 21 | 8091 | `/actuator/health` | 640m | 221 MiB |
| job-service | Spring Boot 4.1.1, Java 21, AMQP | 8084 | `/actuator/health` | 640m | 228 MiB |
| application-service | Spring Boot 4.1.1, Java 21, AMQP | 8085 | `/actuator/health` | 640m | see note |
| interview-service | Spring Boot 4.1.1, Java 21, AMQP | 8086 | `/actuator/health` | 640m | see note |
| resume-service | Spring Boot 4.1.1, Java 21, AMQP, Apache Tika, AWS SDK S3 | 8088 | `/actuator/health` | 896m | see note |
| assessment-service | Spring Boot 4.1.1, Java 21, AMQP, spring-kafka | 8093 | `/actuator/health` | 768m | see note |
| notification-service | Node.js 24, TypeScript, Express 5, socket.io, amqplib, kafkajs | 8087 | `/health` | 384m | 87 MiB |
| email-worker | Node.js 24, TypeScript, amqplib | none | none (no HTTP endpoint) | 256m | 16 MiB |
| ats-service | Python 3.12, FastAPI, sentence-transformers (CPU torch) | 8092 | `/health` | 1536m | 496 MiB |
| ai-service *(profile `ai`)* | Node.js 24, TypeScript, Express 4, ioredis, amqplib | 8089 | `/health` | 384m | 52 MiB |
| proctoring-service *(profile `proctoring`)* | Python 3.12, FastAPI, YOLOv8, MediaPipe, OpenCV, dlib | 8094 | `/health` reports `UP` | 2g | 616 MiB |
| rabbitmq | `rabbitmq:3.13-management-alpine` | 5672 | `rabbitmq-diagnostics ping` | 512m | 157 MiB |
| redis *(profile `ai`)* | `redis:7.2-alpine` | 6379 | `redis-cli ping` | 256m | 8 MiB |
| kafka *(profile `proctoring`)* | `apache/kafka:3.7.0`, single-node KRaft | 9092 | `kafka-broker-api-versions.sh` | 768m | 244 MiB |
| kafka-init *(profile `proctoring`)* | same image, runs once and exits | – | – | 256m | – |
| web *(profile `web`)* | Caddy 2.10 serving the React (Vite) build; forwards `/api` and `/ws` to the gateway | 80, 443 | internal `:2080/healthz` | 128m | about 40 MiB |

Notes

- Idle RSS was read with `docker stats` right after startup on the development machine. The four
  services marked "see note" were only measured while the Docker VM was short of memory and
  swapping (160–230 MiB), so those readings are not reliable; expect them to sit in the same
  220–270 MiB range as the other Spring Boot services.
- README.md still describes resume-service as Node.js. It is a Spring Boot service; its directory
  only contains a stray `node_modules/`, which the `.dockerignore` excludes.
- `Services-folder/resume-service/uploads/` contains real uploaded resumes. It is excluded from
  the image build and is now listed in `.gitignore`.

---

## 4. Build strategy

### Java (10 services)

Two stages, identical for every Spring Boot service:

1. **Build** on `maven:3.9-eclipse-temurin-21`: copies `pom.xml` and `src/`, runs
   `mvn -B -ntp -Dmaven.test.skip=true package`, then splits the fat jar with Spring Boot's
   `jarmode=tools extract --layers`.
2. **Runtime** on `eclipse-temurin:21-jre-jammy`: copies the four layers, runs as the non-root
   user `snaphire` (uid 10001), `ENTRYPOINT ["java", "-jar", "application.jar"]`.

Details that matter:

- **No Maven wrapper exists** in this repository, so the Maven image provides the build tool.
- **No multi-module build.** Every service has its own standalone `pom.xml` inheriting directly
  from `spring-boot-starter-parent`; `shared/` contains no code. Each build context is therefore
  just that service's directory.
- **Jar name is not hardcoded.** Each module produces `<artifactId>-0.0.1-SNAPSHOT.jar`. The
  build step picks up the single jar in `target/` and fails if there is not exactly one.
- **Maven repository is a BuildKit cache mount** (`id=snaphire-m2`) shared by all ten builds, so
  dependencies download once and never land in an image layer. `sharing=locked` runs the Maven
  steps one at a time.
- **Layered jars** mean services with the same dependency set share those layers on disk: four
  of the images differ by about 100 kB of unique content.
- **Tests are skipped in the image build.** They need MongoDB/RabbitMQ and belong in CI.
- **Heap** follows the container limit: `JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=60.0
  -XX:+ExitOnOutOfMemoryError`.
- **Signals.** The JVM is PID 1 and receives SIGTERM directly; Spring Boot's graceful shutdown is
  on by default in these versions. Compose gives Java services `stop_grace_period: 40s`.
- **Base image choice.** The Ubuntu-based JRE (glibc) rather than Alpine, for compatibility with
  Netty's native transport, Tika and the Kafka client's native codecs.

### Node.js (3 services)

Three stages on `node:24-bookworm-slim` (Node 24 is what these services run on in development):

1. `npm ci` + `npm run build` (TypeScript → `dist/`)
2. `npm ci --omit=dev` (production dependencies only)
3. Runtime: `dist/` + production `node_modules` + `package.json`, user `node`, `tini` as PID 1.

The image runs `node dist/server.js` (or `dist/index.js` for email-worker), not the `npm start`
script, which uses the ts-node loader. That loader is what `run-dev.ps1` documents as failing for
ai-service on Node 24; the compiled output starts normally.

`tini` is installed because Node as PID 1 ignores SIGTERM unless the application handles it, and
none of these services do.

### Python (2 services)

Single stage on `python:3.12-slim-bookworm` (3.12 matches the local virtualenvs).

- **Single stage on purpose.** Every dependency installs from a prebuilt wheel, so there is no
  compiler to leave behind. A build stage would only store several GB of packages twice on the
  build host.
- **CPU-only PyTorch.** On Linux, PyPI's default `torch` wheel bundles the CUDA runtime. The
  Dockerfiles install `torch` (and `torchvision` for proctoring) from
  `https://download.pytorch.org/whl/cpu` first, pinned through build arguments to the versions
  the local virtualenvs use (`torch 2.14.0`, `torchvision 0.29.0`).
- **ats-service** bakes the `all-MiniLM-L6-v2` model into the image. The service already tries
  `local_files_only=True` first, so the container starts with no call to Hugging Face.
- **proctoring-service** installs `face_recognition` with `--no-deps`, exactly as `run-dev.ps1`
  does, and copies the YOLO weights from `models/`. It needs `libgl1` and `libglib2.0-0` for
  OpenCV. It is **x86_64 only** as built and tested.
- uvicorn is PID 1 and handles SIGTERM itself.

### Image sizes (as built on 2026-10-11)

| Image | Size |
|---|---|
| Spring Boot services | 479–598 MB each, about 0.9 GB on disk for all ten because layers are shared |
| Node services | 333–384 MB each, about 0.42 GB on disk for all three |
| ats-service | 2.24 GB |
| proctoring-service | 3.81 GB |

---

## 5. Configuration and secrets

All deployment-specific values live in `.env` at the repository root. `.env` is git-ignored;
`.env.example` is the template and contains placeholders only.

```bash
cp .env.example .env
```

### Required — Compose refuses to start without these

| Variable | Used by | Notes |
|---|---|---|
| `MONGODB_ATLAS_URI` | every service except gateway, email-worker, proctoring | Must be a replica set (Atlas is). Do not end it with a bare `/` |
| `JWT_SECRET` | every service except email-worker | At least 32 bytes. Generate with `openssl rand -base64 64` |
| `RABBITMQ_USERNAME` | RabbitMQ container and all AMQP clients | Created on the broker's first start |
| `RABBITMQ_PASSWORD` | same | Letters and digits only (see below) |
| `CORS_ALLOWED_ORIGINS` | gateway-service, notification-service | Exact frontend origin(s), comma-separated |

### Optional

| Variable | Default | Notes |
|---|---|---|
| `COMPOSE_PROFILES` | empty | `ai`, `proctoring`, or both. `.env.example` sets `ai,proctoring` |
| `GATEWAY_BIND_ADDRESS` | `0.0.0.0` | Set `127.0.0.1` behind a reverse proxy on the same host |
| `GATEWAY_PORT` | `8080` | Host port for the gateway |
| `JWT_ACCESS_TOKEN_EXPIRY` | `900` | **Seconds, numeric** |
| `JWT_REFRESH_TOKEN_EXPIRY` | `604800` | **Seconds, numeric** |
| `AUTH_COOKIE_SECURE` | `false` | Set `true` once the API is served over HTTPS (section 11) |
| `AUTH_COOKIE_SAME_SITE` | `Lax` | `None` (needs `AUTH_COOKIE_SECURE=true`) only for a frontend on a different registrable domain |
| `GATEWAY_RESPONSE_TIMEOUT` | `60s` | Longest the gateway waits for a downstream response |
| `RESUME_STORAGE_TYPE` | `local` | `local` or `s3` (lower-case) |
| `AWS_S3_BUCKET`, `AWS_REGION` | empty, `us-east-1` | Only for `s3` |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | empty | Leave empty on EC2 and use an instance role |
| `RESUME_MONGODB_URI` | value of `MONGODB_ATLAS_URI` | Only if resumes live in a different cluster |
| `AI_PROVIDER` | `mock` | `openai` requires `AI_API_KEY` |
| `AI_API_KEY`, `AI_MODEL` | empty | |
| `AI_REQUEST_TIMEOUT`, `AI_MAX_RETRIES`, `AI_CACHE_TTL`, `MOCK_AI_DELAY_MS` | as in `.env.example` | |
| `IMAGE_REGISTRY`, `IMAGE_TAG` | `snaphire`, `latest` | For pulling pre-built images |

### Set by `docker-compose.yml`, not by `.env`

These are fixed to container addresses and deliberately not read from `.env`, because the same
file also serves `run-dev.ps1`, where they must be `localhost`:

`RABBITMQ_HOST`, `RABBITMQ_PORT`, `REDIS_HOST`, `REDIS_PORT`, `KAFKA_BOOTSTRAP_SERVERS`, every
`*_SERVICE_URL`, `NOTIFICATION_SERVICE_WS_URL`, `PORT` (Node services), `RESUME_STORAGE_PATH`
(`/data/resumes`), and `SPRING_MONGODB_DATABASE=snaphire_resumes` for resume-service.

The last one exists because resume-service's `application.yml` has no `database` key and takes
the database name from the URI path. Pinning it lets resume-service use the same Atlas URI as
every other service.

Variables present in `.env.example` that no service reads today: `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `EMAIL_PROVIDER`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USERNAME`,
`EMAIL_PASSWORD`. email-worker only has a console provider; there is no SMTP code.

Not exposed through Compose (they run on their code defaults): proctoring tuning
(`PROCTORING_*`, `YOLO_MODEL_PATH`), `GATEWAY_CONNECT_TIMEOUT`, `GATEWAY_RESPONSE_TIMEOUT`,
`RESUME_MAX_FILE_SIZE`, `JWT_EXPIRATION`. To change one, add it under that service's
`environment:` in a `docker-compose.override.yml`.

### Rules for secret values

- **RabbitMQ password: letters and digits only.** The Node and Python services build an
  `amqp://user:password@host` URL without URL-encoding, so `@ : / ? #` break the connection.
- **Values containing `$`** must be wrapped in single quotes in `.env`.
- **Do not reuse the development `JWT_SECRET`.** Generate a separate one per environment. There is
  no fallback in the source: every service, and Compose itself, refuses to start without it.
- **RabbitMQ credentials are applied once**, when the `rabbitmq-data` volume is first created.
  Changing them in `.env` later does not change the broker (section 16).
- `.env` on a server: `chmod 600 .env`, owned by the deploy user, never committed.

---

## 6. External dependencies

| Dependency | Required | Connection |
|---|---|---|
| MongoDB Atlas | Yes | `MONGODB_ATLAS_URI`. Outbound TCP 27017 and DNS. The instance's public IP must be on the Atlas IP access list. One logical database per service (`snaphire_auth`, `snaphire_users`, …) on the same cluster |
| Amazon S3 | Only if `RESUME_STORAGE_TYPE=s3` | Bucket + region. Credentials through the AWS SDK default chain (instance role preferred) |
| AI provider (OpenAI API) | Only if `AI_PROVIDER=openai` | `AI_API_KEY`, outbound HTTPS |
| Docker Hub, Maven Central, npm, PyPI, download.pytorch.org, Hugging Face Hub | At **build** time only | Outbound HTTPS from wherever images are built |

Not used anywhere in this codebase, and therefore not deployed: PostgreSQL, ChromaDB, an SMTP
server, a service registry.

---

## 7. Running locally

Prerequisites: Docker Engine 24+ with the Compose v2 plugin (2.20 or newer, for optional
dependencies) and BuildKit. Docker Desktop on Windows/macOS includes all of these.

### Commands (Linux, macOS, Git Bash, WSL)

```bash
cp .env.example .env
```

```bash
./scripts/docker-build.sh
```

```bash
./scripts/docker-up.sh
```

```bash
./scripts/docker-status.sh
```

```bash
./scripts/docker-logs.sh gateway-service
```

```bash
./scripts/docker-down.sh
```

Each script accepts `--help`. If the scripts are not executable after a fresh clone, run
`chmod +x scripts/docker-*.sh` once, or call them as `bash scripts/docker-up.sh`.

| Script | Does |
|---|---|
| `docker-build.sh [service…]` | Builds all images (every profile), or the named ones |
| `docker-up.sh [--build] [--wait] [service…]` | Validates `.env`, lists what will and will not start, runs `docker compose up -d` |
| `docker-down.sh [service…]` | Stops the stack. Keeps volumes and images; rejects `-v` |
| `docker-logs.sh [--tail N] [--since 15m] [--no-follow] [service…]` | Logs, all or selected services |
| `docker-status.sh [--stats]` | State and health per service, gateway check, exit code 1 on problems |

### Windows PowerShell equivalents

The scripts are thin wrappers; in PowerShell use Compose directly from the repository root.

```powershell
Copy-Item .env.example .env
docker compose --profile "*" build
docker compose up -d
docker compose ps --all
docker compose logs --follow --tail 100 gateway-service
docker compose --profile "*" down
```

### Local notes

- **Port 8080** is also used by the host-run gateway from `run-dev.ps1`. Do not run both at
  once, or set `GATEWAY_PORT` to another port in `.env`.
- **Docker Desktop memory.** The full stack needs about 4 GB at idle and more under load. With a
  small Docker VM
  (the development machine has 3.7 GB), start a subset:
  `docker compose up -d gateway-service auth-service job-service`.
- **The default stack talks to the real Atlas cluster** named in `.env`.

### Offline smoke test without Atlas

`docker-compose.local-mongo.yml` adds a throwaway single-node MongoDB replica set and repoints
every MongoDB-backed service at it, overriding the URIs from `.env` for those containers.

```bash
docker compose -f docker-compose.yml -f docker-compose.local-mongo.yml up -d
```

To make the scripts use it, export `COMPOSE_FILE` first
(`docker-compose.yml:docker-compose.local-mongo.yml`; use `;` instead of `:` on Windows).

This override is for testing only. It is a replica set rather than a plain `mongod` because
assessment-service refuses to start without transaction support.

---

## 8. Logs, troubleshooting and updates

### Inspecting

```bash
./scripts/docker-status.sh --stats
```

```bash
./scripts/docker-logs.sh --since 15m --no-follow assessment-service
```

```bash
docker compose ps --all
```

```bash
docker inspect --format '{{json .State.Health}}' snaphire-auth-service-1
```

```bash
docker compose exec rabbitmq rabbitmqctl list_queues name messages consumers
```

Container logs use the `json-file` driver capped at 5 × 10 MB per container.

### Reading the state of a failed container

| What you see | Meaning |
|---|---|
| `Restarting` / rising restart count | The process exits at startup. Read its log; usually a missing variable or an unreachable dependency |
| `running` + `unhealthy` | The process is up but its health endpoint fails. For Spring services, `/actuator/health` shows which component (`mongo`, `rabbit`) is down |
| `Exited (137)` | Killed, usually out of memory. Compare `docker stats` with the `mem_limit` |
| `Exited (143)` | Stopped normally by SIGTERM |
| gateway answers `500 INTERNAL_ERROR` on one route | That route's container is not running, so its name does not resolve |

### How services recover from a lost dependency (tested, see section 14)

| Service | RabbitMQ restarted while running | Started while RabbitMQ is down |
|---|---|---|
| Spring Boot services | Reconnect by themselves — tested | Not tested. Spring AMQP connects lazily and retries, so they are expected to start and connect later |
| notification-service, ai-service | Exit on connection loss and are restarted — tested (behaviour added in this work) | Exit and are restarted until it is back — tested |
| email-worker | Exits and is restarted — tested | Exits and is restarted until it is back — tested |
| ats-service | Not tested. It uses `aio_pika.connect_robust`, which reconnects | Not tested. Its startup would fail and the restart policy would retry |

Behaviour during a MongoDB outage was not tested for any service.

Recovery relies on `restart: unless-stopped`, plus two application-level retries:

- notification-service keeps retrying Kafka in the background (after 5 s, doubling up to every
  2 minutes) when the broker is unavailable; it starts serving without waiting for it. Until it
  connects, its log says
  `Kafka unavailable — proctoring real-time alerts disabled for now ... retrying`.
- Outbox events that cannot be published stay `PENDING` and are retried every 5 seconds until
  RabbitMQ accepts them, however long the outage lasts. (Earlier versions marked them `FAILED`
  after three attempts and never sent them; such events are not picked up automatically.)

### Rebuilding and updating one service

```bash
git pull
```

```bash
./scripts/docker-up.sh --build auth-service
```

This rebuilds only that image and recreates only that container. Other containers keep running.
To force a clean rebuild: `./scripts/docker-build.sh --no-cache auth-service`.

Updating everything: `./scripts/docker-up.sh --build`.

Rolling back: images are tagged `latest` by default. To be able to roll back, build with a
version (`IMAGE_TAG=2026-10-11 ./scripts/docker-build.sh`) and set `IMAGE_TAG` in `.env` to the
version to run.

### Disk housekeeping

```bash
docker system df
```

```bash
docker image prune
```

`docker image prune` removes only untagged images left behind by rebuilds. `docker builder prune`
frees the build cache too, at the cost of slower next builds. Neither touches volumes.

---

## 9. Deploying to AWS EC2

### Sizing

Based on the measurements in section 3 (the four Spring Boot services without a reliable reading
are counted at 240 MiB each). Idle means just after startup; JVM heaps grow with use, up to the
limits:

| | Idle (measured) | Sum of memory limits |
|---|---|---|
| Core stack (13 services + RabbitMQ) | about 3.1 GB | 9.1 GB |
| + profile `ai` (ai-service, Redis) | + 0.1 GB | + 0.6 GB |
| + profile `proctoring` (proctoring-service, Kafka) | + 0.9 GB | + 2.8 GB |
| **Full stack** | **about 4.1 GB** | **12.5 GB** |

| Goal | Instance | Notes |
|---|---|---|
| Full stack | **`t3.xlarge` or `m6i.xlarge` (4 vCPU, 16 GB)** | Recommended starting point |
| Core stack only (`COMPOSE_PROFILES=` empty) | `t3.large` (2 vCPU, 8 GB) + 4 GB swap | Works at idle; limits exceed RAM, so it can swap under load |
| 4 GB instances | Not suitable | Ten JVMs alone need more |

- **Architecture: x86_64.** proctoring-service's wheels were only built and tested on x86_64.
- **Disk: 40 GB gp3.** Images are about 7.5 GB, the build cache adds up to about 10 GB when
  building on the instance, plus logs and volumes.
- **CPU.** proctoring-service is the CPU-heavy part: one frame took 333 ms on the development
  machine, and assessment-service sends one frame per candidate every 5 seconds. Many
  simultaneous proctored candidates will saturate a burstable `t3`; prefer `m6i`/`c6i` or move
  proctoring-service to its own instance in that case. This is an estimate, not a load test.
- **One instance is a single point of failure.** That is acceptable for a first deployment and
  nothing more.

### Step 1 — Launch the instance

- Ubuntu Server 24.04 LTS, x86_64, instance type from the table above, 40 GB gp3 root volume.
- Security group as in section 10.
- Allocate an **Elastic IP** and associate it, then add that IP to the Atlas IP access list.
- If resumes go to S3: attach an IAM role allowing `s3:GetObject`, `s3:PutObject`,
  `s3:DeleteObject` on the bucket, and set the instance metadata hop limit to 2 (Step 6).

### Step 2 — Install Docker

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl git
```

```bash
sudo install -m 0755 -d /etc/apt/keyrings && sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc && sudo chmod a+r /etc/apt/keyrings/docker.asc
```

```bash
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
```

```bash
sudo apt-get update && sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

```bash
sudo systemctl enable --now docker && sudo usermod -aG docker "$USER"
```

Log out and back in so the group change applies, then check with `docker compose version`.

A swap file is cheap insurance against memory spikes during image builds:

```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile && echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### Step 3 — Get the code onto the instance securely

This repository currently has no commits and no remote, so it has to be pushed to a **private**
Git repository first. Before the first commit, confirm with `git status` that `.env` and
`Services-folder/resume-service/uploads/` are not listed.

Use a read-only **deploy key** rather than a personal credential. On the instance:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/snaphire_deploy -N "" -C "snaphire-ec2-deploy" && cat ~/.ssh/snaphire_deploy.pub
```

Add the printed public key to the repository as a deploy key without write access (GitHub:
Settings → Deploy keys). Then:

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/snaphire_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config && chmod 600 ~/.ssh/config
```

```bash
sudo mkdir -p /opt/snaphire && sudo chown "$USER":"$USER" /opt/snaphire
```

Clone with the SSH URL of your repository into `/opt/snaphire` (`git clone <ssh-url> /opt/snaphire`),
then:

```bash
cd /opt/snaphire && chmod +x scripts/docker-*.sh
```

Alternative that keeps source code off the server entirely: build the images elsewhere, push
them to a registry, and give the server only the Compose files and `.env`. Below for a private
Docker Hub repository; Amazon ECR works the same way with `IMAGE_REGISTRY`/`IMAGE_TAG`.

### Alternative — run from a private Docker Hub repository (no source code on the server)

`docker-compose.hub.yml` names all 16 SnapHire images as tags of **one** repository
(`yourname/snaphire:auth-service-1.0.0`, `…:frontend-1.0.0`, …), because Docker Hub's free plan
allows very few private repositories. RabbitMQ, Redis, Kafka and Piston still come from their
public images.

On the build machine (where the source is):

1. On hub.docker.com, create the repository (e.g. `snaphire`) as **Private** first. A push to a
   repository that does not exist creates it with the account's default visibility, often public.
2. In that machine's `.env`: `HUB_REPOSITORY=yourname/snaphire` and `IMAGE_TAG=1.0.0` (a new
   number for every release).
3. `docker login` (an access token with Read & Write), then:

```bash
docker compose -f docker-compose.yml -f docker-compose.hub.yml --profile '*' build
```

```bash
docker compose -f docker-compose.yml -f docker-compose.hub.yml --profile '*' push gateway-service auth-service user-service candidate-service recruiter-service job-service application-service interview-service resume-service assessment-service notification-service email-worker ats-service ai-service proctoring-service web
```

   Name the services as above: a plain `push` would also try to push the third-party images.

On the server:

1. Copy `docker-compose.yml` and `docker-compose.hub.yml` into `/opt/snaphire` (no other files
   are needed), plus [`.env.ec2.example`](../.env.ec2.example) as `/opt/snaphire/.env`
   (`chmod 600`). It is the whole server configuration: fill in `SITE_DOMAIN` and every
   `CHANGE_ME`; the site address, CORS origin, frontend URL and Google redirect URI follow
   `SITE_DOMAIN`, and it already selects both Compose files and the `ai`, `proctoring` and
   `web` profiles.
2. `docker login -u yourname`, with an access token that has **Read-only** scope.
3. Pull and start (no build, so no source is needed):

```bash
cd /opt/snaphire && docker compose pull && docker compose up -d --no-build
```

4. A new release: push images with a new `IMAGE_TAG`, change `IMAGE_TAG` in the server's `.env`,
   then pull and start again. Going back to the previous release is the same with the old number.

The images are built for x86_64 (amd64), which is what the recommended instance types run.

### Step 4 — Provide the secrets

```bash
cd /opt/snaphire && cp .env.example .env && chmod 600 .env
```

Edit `.env` and set at least: `MONGODB_ATLAS_URI`, `JWT_SECRET` (a new one: `openssl rand -base64 64`),
`RABBITMQ_USERNAME`, `RABBITMQ_PASSWORD` (`openssl rand -hex 24` gives a safe one),
`CORS_ALLOWED_ORIGINS`, and the storage/AI values you use. Section 2 of `.env.example` (the
`localhost` values) can be left as it is; Compose ignores it.

Never paste secrets into shell history, a Dockerfile, or `docker-compose.yml`.

Optional — keep the secrets in AWS Systems Manager Parameter Store instead of editing the file by
hand. Store each as a `SecureString` named `/snaphire/prod/<VARIABLE_NAME>`, give the instance
role `ssm:GetParametersByPath` (and `kms:Decrypt` for the key), install the AWS CLI, and render
the file at deploy time:

```bash
aws ssm get-parameters-by-path --path /snaphire/prod/ --with-decryption --query 'Parameters[*].[Name,Value]' --output text | while IFS=$'\t' read -r name value; do printf '%s=%s\n' "${name##*/}" "$value"; done > .env && chmod 600 .env
```

### Step 5 — Build and start

To run the web app in Docker too (one address for everything, HTTPS included), first set up
`.env` as in [section 11, option C](#option-c--the-web-container-the-whole-application-in-docker-one-address).

```bash
cd /opt/snaphire && ./scripts/docker-build.sh
```

The first build takes a while: it downloads the Maven, npm and Python dependencies, including
PyTorch.

```bash
./scripts/docker-up.sh --wait
```

```bash
./scripts/docker-status.sh
```

```bash
curl -s http://127.0.0.1:8080/actuator/health
```

### Step 6 — S3 with an instance role (only if `RESUME_STORAGE_TYPE=s3`)

Containers reach the instance metadata service through one extra network hop. With IMDSv2 and
the default hop limit of 1, the AWS SDK inside resume-service cannot obtain role credentials.
Raise the limit to 2 (run where the AWS CLI has `ec2:ModifyInstanceMetadataOptions`):

```bash
TOKEN=$(curl -s -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60') && INSTANCE_ID=$(curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/instance-id) && aws ec2 modify-instance-metadata-options --instance-id "$INSTANCE_ID" --http-put-response-hop-limit 2 --http-tokens required
```

Leave `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` empty in `.env` when using a role.

### Step 7 — Survive reboots

Two layers:

1. `restart: unless-stopped` on every container plus `systemctl enable docker` (Step 2) brings
   containers back after a crash or reboot.
2. Recommended: the systemd unit in `infrastructure/systemd/snaphire.service`. It stops the stack
   cleanly on shutdown and starts it with `docker compose up -d` on boot, which respects the
   health-based start order (the Docker daemon alone restarts everything at once).

```bash
sudo cp /opt/snaphire/infrastructure/systemd/snaphire.service /etc/systemd/system/snaphire.service && sudo systemctl daemon-reload && sudo systemctl enable --now snaphire.service
```

The unit assumes the checkout is at `/opt/snaphire`.

---

## 10. Security groups

Inbound rules for the instance:

| Port | Source | Purpose |
|---|---|---|
| 22/tcp | Your own IP only (or none, using SSM Session Manager) | Administration |
| 443/tcp | `0.0.0.0/0`, `::/0` | HTTPS, when the TLS proxy runs on the instance |
| 80/tcp | `0.0.0.0/0`, `::/0` | Certificate issuance and HTTP→HTTPS redirect |
| 8080/tcp | **Not public.** Only the load balancer's security group (ALB setup), or your own IP for a first smoke test | Gateway |

Never open: 5672 / 15672 (RabbitMQ), 6379 (Redis), 9092 (Kafka), 27017 (MongoDB), or any
service port (8082–8094, 9081). The Compose file does not publish them, so they are unreachable
even if a rule were added by mistake.

Outbound: the default allow-all is fine. If you restrict it, the stack needs 443/tcp, 27017/tcp
(Atlas) and DNS.

Docker publishes ports by writing its own iptables rules, which bypass `ufw`. Use
`GATEWAY_BIND_ADDRESS=127.0.0.1` and the security group, not `ufw`, to control exposure of 8080.

---

## 11. HTTPS and a domain

The gateway speaks plain HTTP. Put TLS in front of it; do not expose 8080 to the internet in
production. Both options below need a DNS record for the API hostname.

Requirements for whatever sits in front:

- **WebSocket upgrade must be allowed** on `/ws/notifications/`. The frontend connects with the
  websocket transport first, and socket.io's HTTP long-polling fallback does not work through
  the gateway's `ws://` route (it returns 400), so a proxy that blocks upgrades breaks live
  notifications completely.
- **Request bodies up to at least 12 MB**: resume uploads are up to 10 MB and proctoring frames
  are base64 images.
- Recommended: do not forward `/actuator/` from the internet. The gateway permits it without
  authentication and returns health details.

### Option A — Caddy on the instance (simplest; automatic Let's Encrypt certificate)

1. Point an `A` record for the API hostname at the Elastic IP. Open 80 and 443 in the security
   group.
2. In `.env`: `GATEWAY_BIND_ADDRESS=127.0.0.1`, then `./scripts/docker-up.sh`.
3. Install Caddy: `sudo apt-get install -y caddy`
4. Replace `/etc/caddy/Caddyfile` with the following, using your hostname in place of
   `api.example.com`:

```
api.example.com {
    @actuator path /actuator/*
    respond @actuator 404

    reverse_proxy 127.0.0.1:8080
}
```

5. `sudo systemctl reload caddy`

Caddy obtains and renews the certificate, redirects HTTP to HTTPS, and proxies WebSockets without
extra configuration.

### Option B — Application Load Balancer with an ACM certificate

1. Request a certificate for the hostname in AWS Certificate Manager.
2. Create a target group: protocol HTTP, port 8080, health check path `/actuator/health`,
   register the instance.
3. Create an internet-facing ALB with an HTTPS :443 listener using the certificate, forwarding
   to the target group, and an HTTP :80 listener that redirects to HTTPS.
4. Instance security group: allow 8080 only from the ALB's security group.
5. Point the DNS record at the ALB.

ALBs support WebSockets natively. Keep `GATEWAY_BIND_ADDRESS=0.0.0.0` in this setup. To keep
`/actuator/` off the internet here, add a listener rule with a path condition `/actuator/*` and a
fixed 404 response, placed before the forward rule (the target-group health check talks to the
instance directly and is not affected).

### Option C — the `web` container (the whole application in Docker, one address)

The `web` service (profile `web`, image built from `frontend/`) runs Caddy with the built React
app inside, and forwards `/api/*` and `/ws/*` to the gateway over the private network. The site
and the API then share one address: no CORS between them, the refresh cookie stays first-party,
WebSockets work, `/actuator/` answers 404 from outside, and with a domain name Caddy obtains and
renews the HTTPS certificate itself. Every microservice still runs in its own container.

1. Security group: open 80 and 443 (and nothing else publicly).
2. In `.env`:

   | Setting | Value |
   |---|---|
   | `COMPOSE_PROFILES` | `ai,proctoring,web` |
   | `SITE_ADDRESS` | `app.example.com` (a DNS `A` record must point at the Elastic IP), or `:80` for a quick test by IP |
   | `GATEWAY_BIND_ADDRESS` | `127.0.0.1` (8080 is only for the web container and you) |
   | `CORS_ALLOWED_ORIGINS` | `https://app.example.com` (with `:80`: `http://<elastic-ip>`) |
   | `AUTH_COOKIE_SECURE` | `true` with HTTPS; `false` while testing over plain HTTP |
   | `FRONTEND_URL` | `https://app.example.com` |
   | `GOOGLE_REDIRECT_URI` | `https://app.example.com/api/v1/auth/google/callback`, also added to the OAuth client in Google Cloud Console |

3. `./scripts/docker-build.sh` (builds the `web` image too), then `./scripts/docker-up.sh --wait`.
4. Open `https://app.example.com`.

Plain HTTP by IP (`SITE_ADDRESS=:80`) is fine to look around, but **browsers allow the camera and
microphone only on HTTPS** (and on `localhost`), so proctored assessments cannot start, and Google
does not accept an IP address as a redirect URI. Without a domain of your own yet, a wildcard-DNS
name such as `<elastic-ip-with-dashes>.sslip.io` (for example `13-234-56-78.sslip.io`) resolves to
the server and gets a Let's Encrypt certificate like any domain; for real use, and for Google
sign-in, use a domain you own.

The `caddy-data` volume holds the certificates; keep it, or every recreation asks Let's Encrypt
again (which is rate limited). Updating the site is `./scripts/docker-up.sh --build web`.

### After HTTPS is in place

- Set `CORS_ALLOWED_ORIGINS` to the frontend's `https://` origin and recreate the gateway and
  notification-service: `./scripts/docker-up.sh gateway-service notification-service`.
- Host the frontend and the API under the same registrable domain (for example
  `app.example.com` and `api.example.com`). The refresh-token cookie is `SameSite=Lax`, so
  browsers do not send it on cross-site requests. If the domains must differ, set
  `AUTH_COOKIE_SAME_SITE=None` together with `AUTH_COOKIE_SECURE=true`.
- Set `AUTH_COOKIE_SECURE=true` and recreate auth-service: `./scripts/docker-up.sh auth-service`.
- Build the frontend with `VITE_API_BASE_URL=https://<api-host>/api/v1` (see
  `frontend/.env.example`); it defaults to the local gateway.

---

## 12. Persistent data and backups

| Data | Where | Volume | Backup |
|---|---|---|---|
| All business data | MongoDB Atlas | – | Atlas backups (configure in Atlas; this is the system of record) |
| Resume files, `RESUME_STORAGE_TYPE=s3` | S3 bucket | – | Enable bucket versioning |
| Resume files, `RESUME_STORAGE_TYPE=local` | resume-service | `snaphire_resume-uploads` | **Must be backed up** — see below |
| Queued messages, durable queues, broker users | RabbitMQ | `snaphire_rabbitmq-data` | EBS snapshot |
| Proctoring event stream | Kafka | `snaphire_kafka-data` | None needed; MongoDB holds the authoritative record |
| AI result cache and locks | Redis | `snaphire_redis-data` | None needed; cache only |

Volumes survive `docker compose down`, container recreation, image rebuilds and reboots. They are
removed only by `docker compose down -v` or `docker volume rm`. The scripts never do either.

RabbitMQ runs with a fixed hostname because it stores data under its node name; without it, a
recreated container would start with an empty broker.

Back up the locally stored resumes to a dated archive in the current directory:

```bash
docker run --rm -v snaphire_resume-uploads:/data:ro -v "$PWD":/backup alpine tar czf "/backup/resume-uploads-$(date +%F).tgz" -C /data .
```

For the instance as a whole, schedule EBS snapshots of the root volume with Amazon Data Lifecycle
Manager. On a single instance, prefer `RESUME_STORAGE_TYPE=s3` so resume files do not live on
the instance disk at all.

---

## 13. Using AWS-managed services

Nothing is migrated automatically. What each move involves:

| Component | Managed option | What it takes |
|---|---|---|
| MongoDB | **Already managed** (Atlas) | Nothing. Amazon DocumentDB is not a drop-in: the application uses multi-document transactions and assessment-service checks for a replica set at startup, so compatibility would have to be tested |
| Resume files | Amazon S3 | Already supported: `RESUME_STORAGE_TYPE=s3`, bucket, region, instance role |
| Redis | Amazon ElastiCache | Override `REDIS_HOST`/`REDIS_PORT` for ai-service and drop the `redis` service. ai-service's client sets neither TLS nor a password, so the cache must allow unencrypted, unauthenticated access from the instance's security group — or the client code must change |
| RabbitMQ | Amazon MQ for RabbitMQ | **Needs code changes.** Amazon MQ only accepts TLS (`amqps`, port 5671); the Node and Python services hardcode `amqp://`, and the Spring services would need `spring.rabbitmq.ssl.enabled` |
| Kafka | Amazon MSK | Override `KAFKA_BOOTSTRAP_SERVERS` for assessment-service and notification-service and drop `kafka`/`kafka-init`. Both clients are configured for plaintext with no authentication, so the cluster must allow plaintext from the instance, or the client code must change. Create `proctoring.events` (6 partitions) on the cluster. Rarely worth it for this single low-volume topic |

Overrides belong in a `docker-compose.override.yml` on the server (Compose loads it
automatically), for example to point ai-service at ElastiCache:

```yaml
services:
  ai-service:
    environment:
      REDIS_HOST: my-cache.xxxxxx.use1.cache.amazonaws.com
```

---

## 14. What was tested

Environment: Windows 11, Docker Desktop (Engine 29.7.2, Compose v5.4.0), Docker VM with
12 CPUs and 3.7 GB RAM, on 2026-10-11. Because of the 3.7 GB limit the stack was started and
verified **in overlapping batches, never all 19 containers at once**.

### Executed

| Check | Result |
|---|---|
| `docker compose config` for the base file, with the local-mongo override, with and without profiles | Valid |
| Compose refuses to start with `JWT_SECRET` missing | Confirmed |
| auth-service with `JWT_ACCESS_TOKEN_EXPIRY=15m` (the value the old `.env.example` suggested) | Fails to start, as documented in section 16 |
| Build of all 15 service images | All succeeded |
| Each Java build produced its `<artifactId>-0.0.1-SNAPSHOT.jar` | Confirmed in all ten build logs |
| Static cross-check: every variable Compose passes is one the service reads; all 37 internal addresses resolve to a Compose service, on its real port, on a shared network; only the gateway publishes a port | 0 problems |
| Containers reach `healthy`: all 10 Java services, notification-service, ai-service, ats-service, proctoring-service, RabbitMQ, Redis, Kafka (email-worker has no health check and logged a successful connection) | Confirmed |
| All images run as a non-root user | Confirmed (`snaphire` / `node`) |
| Through the gateway: register, login, `GET /auth/me` with the token, tampered token → 401, missing token → 401, refresh with cookie | All as expected |
| CORS preflight: allowed origin accepted, foreign origin → 403 | Confirmed |
| Downstream services accept the gateway-forwarded JWT (user, candidate, recruiter, notification, resume) | Confirmed (they answered with application-level responses, not 401) |
| Spring services' health shows `mongo` and `rabbit` UP, including interview-service after its config fix | Confirmed |
| assessment-service passes its replica-set check | Confirmed (against the local replica set) |
| Resume upload through the gateway → file on the volume → document in database `snaphire_resumes` → resume-service calls ats-service → parsing `COMPLETED` → download byte-identical | Confirmed |
| WebSocket upgrade through the gateway to notification-service | `101 Switching Protocols` |
| proctoring-service: all four detectors loaded; one frame analysed; no token → 401, candidate token → 403, system token → 200 | Confirmed |
| assessment-service reaches proctoring-service by service name | Confirmed |
| ats-service loads its model from the image without contacting Hugging Face | Confirmed in its log |
| Fresh Kafka volume: `kafka-init` creates `proctoring.events` with 6 partitions, then notification-service subscribes | Confirmed |
| RabbitMQ restarted under running services (application, job, notification, ai, email-worker): all consumers return | Confirmed after the fixes (before them, notification-service and ai-service stayed up with no consumers) |
| notification-service, ai-service and email-worker started while RabbitMQ is down recover when it returns | Confirmed after the fix (before it, notification-service hung) |
| Scripts: `docker-build.sh` (all images and a single service), `docker-up.sh` (a subset, with `--wait`), `docker-status.sh`, `docker-logs.sh`, `docker-down.sh` (stack removed, all volumes kept, `-v` refused) | Ran against the test stack under Git Bash |

All runtime tests used the local MongoDB override, a generated throwaway `JWT_SECRET`, and
`RESUME_STORAGE_TYPE=local`. No request was sent to the real Atlas cluster or to AWS.

### Not executed

| Not tested | Why |
|---|---|
| The whole stack running simultaneously | 3.7 GB Docker VM |
| Connection to the real MongoDB Atlas cluster from containers | Deliberately avoided touching real data |
| `RESUME_STORAGE_TYPE=s3`, instance-role credentials, the IMDS hop-limit step | No AWS environment |
| `AI_PROVIDER=openai` | No API key used; ai-service was started with the mock provider only |
| A proctored exam end to end (assessment-service sending frames, events flowing through Kafka to a recruiter notification) | Needs a full recruiter/candidate scenario; each hop was verified separately instead |
| application-service, interview-service, assessment-service business flows | Only startup, health and dependency wiring were verified |
| Anything on EC2 or on Linux: the install commands, the scripts under a native Linux shell, the systemd unit, security groups, Caddy/ALB, reboot behaviour | No AWS or Linux host available. The systemd unit and proxy configuration are untested as written |
| Unit/integration test suites | Not part of the image build |
| arm64 builds | Not attempted |
| Load or soak testing | Not attempted |

---

## 15. Known limitations and security notes

### Changes made to application code and configuration

Kept to what containerised operation required:

1. `interview-service/src/main/resources/application.yml` — added the `spring.rabbitmq` block the
   other four AMQP services already have. It had none and silently used Spring's
   `localhost:5672` default, which does not exist inside a container. Defaults are unchanged.
2. `notification-service/src/server.ts` — a failed startup now calls `process.exit(1)` instead of
   setting `process.exitCode`. With MongoDB connected and RabbitMQ unavailable, the process
   stayed alive forever without listening.
3. `notification-service/src/config/rabbitmq.ts` and `ai-service/src/config/rabbitmq.ts` — exit
   when the AMQP connection closes. Without it, a RabbitMQ restart left both services running
   and reporting healthy with no consumers.

Effect on host-run development: these two services now exit when RabbitMQ goes away instead of
staying up silently; restart them as before.

### Issues found during containerisation, since fixed

- The frontend's API URL is configurable (`VITE_API_BASE_URL`, see `frontend/.env.example`); the
  frontend itself is still not containerised.
- The refresh cookie's `Secure` and `SameSite` flags are configurable (`AUTH_COOKIE_SECURE`,
  `AUTH_COOKIE_SAME_SITE`).
- No service has a fallback JWT secret any more; each refuses to start without `JWT_SECRET`.
- assessment-service declares its own `KafkaAdmin`, so it creates `proctoring.events` with 6
  partitions itself (`kafka-init` still does too; both are idempotent).
- notification-service retries Kafka in the background, and outbox events are retried until
  published (section 8).
- The gateway response timeout defaults to `60s` instead of `10000s`.
- RabbitMQ's healthcheck is `check_port_connectivity` instead of `ping`. `ping` passed before the
  AMQP port accepted connections, so on a cold start the Node services crashed with
  `ECONNREFUSED` and restarted, and `./scripts/docker-up.sh --wait` reported a failure.

### Existing issues found and not changed

These are application matters outside containerisation. They are listed so they are not a
surprise in production.

- **`/actuator/health` is public through the gateway** with `show-details: always`. Block
  `/actuator/` at the proxy (section 11).
- **email-worker only logs emails** (console provider) and deduplicates in memory, so a restart
  can reprocess a redelivered event.
- **RabbitMQ management plugin is enabled** in the image (same as development). Its port is not
  published.

### Deployment limitations

- Single host, single replica of everything: no high availability, and a deploy of a service is
  a short outage of that service.
- No TLS between containers. Traffic stays on private Docker networks on one host.
- Kafka and RabbitMQ are single nodes with replication factor 1.
- Images are tagged `latest` unless `IMAGE_TAG` is set.
- Container hardening applied: non-root users, `no-new-privileges`, all capabilities dropped for
  SnapHire's own images. Not applied: read-only root filesystems, image vulnerability scanning,
  image signing.
- No CI/CD pipeline, centralised logging, metrics or alerting are set up by this work.

---

## 16. Common errors

| Symptom | Cause | Fix |
|---|---|---|
| `required variable JWT_SECRET is missing a value` (or another variable) | `.env` missing or incomplete | `cp .env.example .env` and fill it in |
| auth-service keeps restarting; log shows `UnsatisfiedDependencyException` during bean creation | `JWT_ACCESS_TOKEN_EXPIRY` / `JWT_REFRESH_TOKEN_EXPIRY` given as `15m` / `7d`; they are bound to numeric fields | Use seconds: `900`, `604800` |
| assessment-service exits with "requires a MongoDB replica set" | URI points at a standalone MongoDB | Use the Atlas URI, or the local-mongo override |
| Most services `unhealthy` / restarting with MongoDB timeouts | Instance IP not on the Atlas access list, or outbound 27017 blocked | Add the Elastic IP in Atlas; check egress rules |
| Gateway returns `500 INTERNAL_ERROR` for `/api/v1/ai/**` (or another single route) | That service's container is not running, often because its profile is off | Enable the profile in `COMPOSE_PROFILES`, then `./scripts/docker-up.sh` |
| Proctoring calls fail with "unavailable" | `proctoring` profile not enabled | Add `proctoring` to `COMPOSE_PROFILES` |
| `ACCESS_REFUSED` from RabbitMQ after editing `RABBITMQ_PASSWORD` | Broker credentials are set only when the volume is first created | `docker compose exec rabbitmq rabbitmqctl change_password <user> <new-password>`, then restart the client services |
| RabbitMQ clients fail to connect with a password containing `@`, `:` or `/` | URL built without encoding | Use letters and digits only |
| Browser shows a CORS error | Origin not listed exactly in `CORS_ALLOWED_ORIGINS` | Set the exact scheme+host+port, recreate gateway-service |
| Login works but the session is lost after the access token expires | Refresh cookie not sent cross-site | Serve frontend and API under one registrable domain |
| Live notifications never connect behind a proxy | WebSocket upgrade blocked | Allow upgrades on `/ws/notifications/` |
| Resume upload fails with `413` behind nginx | nginx default body limit is 1 MB | `client_max_body_size 12m;` |
| resume-service: "Unable to load credentials" with `s3` | No role credentials reachable from the container | Attach the instance role and set the IMDS hop limit to 2 (section 9, step 6) |
| Log line `Kafka unavailable — proctoring real-time alerts disabled for now ... retrying` | Kafka is not reachable (yet) | Nothing if it stops after Kafka is up; otherwise check that the `proctoring` profile is enabled |
| Container `Exited (137)` | Out of memory | Raise its `mem_limit` or use a larger instance |
| Build fails with `no space left on device` | Disk full | `docker system df`, then `docker image prune` / `docker builder prune` |
| `bad interpreter: /usr/bin/env^M` running a script | Windows line endings | `sed -i 's/\r$//' scripts/docker-*.sh` (`.gitattributes` prevents this for git checkouts) |
| `Permission denied` running a script | Executable bit missing | `chmod +x scripts/docker-*.sh` |
| `port is already allocated` on 8080 | Something else uses the port (for example the host-run gateway) | Stop it or change `GATEWAY_PORT` |
| `docker compose` reports `required: false` as unsupported | Compose older than 2.20 | Upgrade the Compose plugin |
