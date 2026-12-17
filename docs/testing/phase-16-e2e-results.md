# Phase 16 — Real Test Results (2026-09-14)

Every number below is from an actual command run during this phase, not carried over from a prior report. See [phase-16-proctoring-audit.md](./phase-16-proctoring-audit.md) for the full narrative and root-cause analysis behind each fix.

## Java (`mvn test`, per service)

| Service | Tests run | Failures | Errors | Result |
|---|---|---|---|---|
| assessment-service | 124 | 0 | 0 | ✅ |
| auth-service | 6 | 0 | 0 | ✅ |
| resume-service | 7 | 0 | 0 | ✅ |
| gateway-service | 16 | 0 | 0 | ✅ (10 full-context `GatewayApplicationTests` + 6 `SecurityConfigCorsTest`) |
| user-service | — | — | — | `BUILD SUCCESS`, no test files exist |
| candidate-service | — | — | — | `BUILD SUCCESS`, no test files exist |
| recruiter-service | — | — | — | `BUILD SUCCESS`, no test files exist |
| job-service | — | — | — | `BUILD SUCCESS`, no test files exist |
| application-service | — | — | — | `BUILD SUCCESS`, no test files exist |
| interview-service | — | — | — | `BUILD SUCCESS`, no test files exist |

**Java total: 153 run, 153 passed, 0 failed.**

## Python (`pytest -q`)

| Service | Tests run | Result |
|---|---|---|
| proctoring-service | 23 | ✅ |
| ats-service | 32 | ✅ |

**Python total: 55 run, 55 passed.**

## Node/TypeScript

| Service | `tsc --noEmit` | Jest tests | Result |
|---|---|---|---|
| ai-service | clean | 5/5 | ✅ |
| notification-service | clean | 0 (no test files) | type-checks, untested |
| email-worker | clean | 0 (no test files) | type-checks, untested |

## Frontend

- `npx vitest run` → **93/93 passed**, 15/15 test files.
- `npx tsc -b` → clean, no errors.
- `npm run build` → succeeds (`vite build`).

## Live, real-infrastructure verification (not mocked)

| Check | Result |
|---|---|
| `auth-service` started against a real MongoDB Atlas scratch database, register → login → call protected `/api/v1/auth/me` with the issued token | **200**, full user object returned — proves the JWT filter double-registration fix on a genuinely running server |
| Same endpoint, no token | **401** `UNAUTHORIZED` (was **403** before this phase's second fix — see audit §5) |
| Same endpoint, garbage token | **401** `UNAUTHORIZED` (was 403 before) |
| Full proctored-exam flow: real `assessment-service` + real `proctoring-service` + real MongoDB scratch database, driven with the actual sample photos from `AI-Proctoring-System-main` | **38/38 assertions passed** — unchanged from the prior session, re-run after this phase's Java-wide fixes to confirm no regression |
| Scratch databases dropped afterward | Confirmed by re-listing databases: `snaphire_auth_phase16_smoketest` and `snaphire_assessments_e2e_proctoring` both absent |

## What did NOT run, and why

| Not run | Reason |
|---|---|
| `AssessmentAssignmentTransactionIT` (real-replica-set MongoDB transaction test) | Needs Docker; `docker ps` fails in this environment (`failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`) |
| Any RabbitMQ-dependent behavior (job/application/interview/resume outbox publishing, notification consumption) | Same — RabbitMQ runs via `docker-compose.dev.yml`, unavailable here |
| A full candidate/recruiter flow through the live **gateway**, all ten Java services + Redis + RabbitMQ + both Python services + the frontend running simultaneously | Not attempted: requires orchestrating and safely tearing down eleven-plus long-running processes across every port they claim, which was not practical to do safely within this session on top of everything else in this phase. The pieces that make it up (auth live, assessment+proctoring live) are each independently proven above. |
| Full RBAC/IDOR test suites for `user-service`, `candidate-service`, `recruiter-service`, `job-service`, `application-service`, `interview-service` | These services have zero tests today (a pre-existing gap, not introduced by this phase) and writing meaningful suites for six services is a multi-day effort in its own right — see the audit's recommended next phase |

No number in this document represents a skipped or assumed result reported as a pass.
