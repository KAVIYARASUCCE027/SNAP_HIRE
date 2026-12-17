# Local Development Guide

## Prerequisites
- Docker Desktop
- Java 21
- Node.js (v18+)
- npm
- Maven
- Git
- Python

## Environment Setup
1. Copy `.env.example` to `.env`.
2. Configure `MONGODB_ATLAS_URI` with a valid MongoDB Atlas connection string (see `mongodb-atlas.md`).

## Running the Whole Stack
`run-dev.ps1` in the repository root starts Redis and RabbitMQ in Docker, then every backend service
in its own PowerShell window (Spring Boot services via `mvn spring-boot:run`, Node services from their
compiled `dist/` output, the Python services from their `.venv`). It needs `JWT_SECRET`,
`MONGODB_ATLAS_URI` and the RabbitMQ/Redis settings in `.env`; no service has a fallback secret.

```powershell
.\run-dev.ps1               # Redis + RabbitMQ, then all services
.\run-dev.ps1 -WithKafka    # also start Kafka (only needed for live proctoring alerts)
```

Each Spring Boot service runs with `-Xmx512m -XX:+UseSerialGC` so ten JVMs fit on one machine. Set
`SNAPHIRE_DEV_JVM_ARGS` to override those JVM arguments.

Start the frontend separately with `npm run dev` in `frontend/`. It calls the gateway at
`http://localhost:8080/api/v1` unless `VITE_API_BASE_URL` says otherwise (see `frontend/.env.example`).

## Infrastructure Management
Use the provided PowerShell scripts in the `scripts/` directory to manage local development dependencies.

### Startup
```powershell
.\scripts\start-infrastructure.ps1
```

### Status Check
```powershell
.\scripts\status-infrastructure.ps1
```

### Verification
```powershell
.\scripts\verify-infrastructure.ps1
```

### Shutdown
```powershell
.\scripts\stop-infrastructure.ps1
```

## Service Access Ports
- **API Gateway**: `http://localhost:8080` (Primary public entry point)
- **Frontend App**: `http://localhost:5173`
- **RabbitMQ Management**: [http://localhost:15672](http://localhost:15672) (Credentials in `.env`)
- **Redis**: `localhost:6379`
- **MongoDB**: External (MongoDB Atlas)
