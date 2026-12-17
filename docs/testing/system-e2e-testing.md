# System E2E Testing

Date: 2026-08-27

## Overview
Phase 13 introduces a global integration and End-to-End (E2E) test suite using Jest and Axios. The tests run completely externally to the microservices, interacting exclusively with the API Gateway on port 8080. This guarantees that all cross-service boundaries, JWT propagation, and network routing are identical to the real production deployment.

## Structure
The E2E suite is located in `/tests/e2e`.

- `auth.test.ts`: Candidate & Recruiter Registration, Login, JWT verification, and 401 handling.
- `rbac.test.ts`: Verifies IDOR constraints (Candidate A cannot modify Candidate B, Recruiter A cannot edit Recruiter B's jobs).
- `users.test.ts`: Testing `GET /api/v1/users/me` and candidate profile management.
- `jobs.test.ts`: Recruiter creating, updating, publishing, and candidate discovering jobs.
- `applications.test.ts`: Submitting applications, testing for 409 duplicate errors, recruiter reviewing applications.
- `ai.test.ts`: AI resume analysis using the `MockAIProvider` and testing the RabbitMQ async flow and DB result storage.
- `failure-paths.test.ts`: Ensures 401, 403, and 404 propagate gracefully without leaking stack traces.

## How to Run
1. Start infrastructure and all microservices.
```bash
./scripts/start-all.ps1   # Or the equivalent local startup script
```
2. Run the E2E tests:
```bash
cd tests/e2e
npm run test:e2e
```

## Security & Isolation
- Each E2E test dynamically generates unique user emails using UUIDs (`candidate-<uuid>@test.com`) to ensure complete isolation and prevent database collisions.
- Passwords are deterministic (`Password123!`).
- Cleanups are intentionally deferred to database wipe utilities or TTL settings to prevent accidental destruction of running data.
