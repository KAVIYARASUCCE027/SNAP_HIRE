# SNAP_HIRE

SNAP_HIRE is currently in **Phase 1 — Architecture & Repository Foundation**.

## Architecture
SNAP_HIRE is a microservices-based recruitment platform. It connects candidates and recruiters, facilitating the entire hiring lifecycle from job creation to final offer.

## Technology Stack
- **Frontend**: React, TypeScript, Vite, React Router, Zustand, Axios
- **API Gateway**: Spring Cloud Gateway, Java 21, Spring Boot
- **Core Services**: Spring Boot, Java 21, Spring Data MongoDB, Spring Security
- **Async Services**: Node.js, TypeScript, Express
- **Databases & Infrastructure**: MongoDB Atlas, Redis, RabbitMQ, Kafka (proctoring-event stream only — see `docs/architecture/kafka-topology.md`)
- **Testing**: Python (pytest, requests, websockets, locust)

## Services
1. **API Gateway**: Routing, CORS, authentication token validation, rate limiting, and correlation ID.
2. **Auth Service**: Authentication, JWT tokens, RBAC foundation, and password hashing.
3. **User Service**: User profile management and preferences.
4. **Candidate Service**: Candidate-specific profiles, skills, education, and experience.
5. **Job Service**: Job creation, lifecycle management, and search.
6. **Application Service**: Core application state machine and history tracking.
7. **Interview Service**: Interview scheduling and feedback collection.
8. **Notification Service** (Node.js): Real-time WebSockets, chat, and asynchronous email delivery.
9. **Resume Service** (Node.js): Resume upload, validation, parsing, and AI integration.

## Repository Structure
```
SNAP_HIRE/
├── docs/                 # Architecture, API, and Database documentation
├── frontend/             # React + Vite frontend application
├── gateway-service/      # API Gateway (Spring Cloud Gateway)
├── auth-service/         # Core Auth service (Spring Boot)
├── user-service/         # User service (Spring Boot)
├── candidate-service/    # Candidate service (Spring Boot)
├── job-service/          # Job service (Spring Boot)
├── application-service/  # Application state service (Spring Boot)
├── interview-service/    # Interview scheduling service (Spring Boot)
├── notification-service/ # Real-time and email notifications (Node.js)
├── resume-service/       # File processing and parsing (Node.js)
├── shared/               # Shared API/Event contracts only
├── tests/                # Python-based test suite
└── infrastructure/       # IaC and deployment scripts (future)
```

## Local Development
- MongoDB uses MongoDB Atlas.
- Redis, RabbitMQ, and Kafka run locally via Docker Compose (Kafka is optional — only needed for the real-time proctoring alert path).
- Configuration is provided via `.env` files (see `.env.example`).

## Docker Deployment
The whole backend can also run in containers (locally or on a single AWS EC2 instance):

```
cp .env.example .env        # fill in the secrets
./scripts/docker-up.sh
```

With `web` added to `COMPOSE_PROFILES`, the React app runs in Docker as well, behind Caddy on
ports 80/443 (automatic HTTPS for a domain), so the whole application is one `docker compose up`.

`docker-compose.yml` is that stack; `docker-compose.dev.yml` remains the infrastructure-only file
used by `run-dev.ps1`. Full guide: [docs/DOCKER_DEPLOYMENT.md](docs/DOCKER_DEPLOYMENT.md).

## Development Roadmap
- Phase 0 — Product Definition (COMPLETE)
- Phase 1 — Architecture & Repository (CURRENT)
- Phase 2 — Development Infrastructure
- Phase 3 — API Gateway
- Phase 4 — Auth Service
- Phase 5 — Gateway Authentication
- Phase 6 — User + Candidate Services
- Phase 7 — Job Service
- Phase 8 — Application Service
- Phase 9 — Resume Service
- Phase 10 — Application + Resume Integration
- Phase 11 — Notification Service
- Phase 12 — WebSocket + Chat
- Phase 13 — Interview Service
- Phase 14 — AI Integration
- Phase 15 — Security Hardening
- Phase 16 — Testing + Python QA
- Phase 17 — Observability Foundation
- Phase 18 — Product Validation
- Deployment Track — Later
