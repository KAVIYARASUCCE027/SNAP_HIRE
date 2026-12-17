# Phase 16 — AI Proctoring Completion, System Hardening & Production Readiness: Audit

**Date:** 2026-09-14
**Scope:** Full repository audit of the assessment + AI proctoring workflow and its dependencies, verified against actual source code and actual `mvn`/`pytest`/`vitest` runs — not against the prior session's own summary of itself.

This document is the evidence trail behind the fixes made in this phase. Every claim below was checked by reading the real file or running a real command; where something could not be verified (no infrastructure, no time), that is stated explicitly rather than assumed.

---

## 1. Executive summary

| Area | Status before this phase | Status after this phase |
|---|---|---|
| Java services compiling | 2 of 10 (assessment-service only, from the prior session) | **10 of 10** |
| Java services' own tests passing | assessment-service: 124/124 | assessment-service 124, auth-service 6, resume-service 7, gateway-service 16 — **all passing**; 5 services have zero tests (pre-existing gap, not introduced here) |
| Login → protected endpoint, live | Broken (401 on every valid token) | **Verified working** against a real running auth-service with a real MongoDB Atlas scratch database (see §4) |
| Gateway startable at all | No (compile error) | **Yes** — required pinning gateway-service to Spring Boot 3.4.1, a deliberate exception (see §3) |
| Assessment/proctoring feature set | Built in the prior session, never verified against a *rebuilding* Java stack | Re-verified: 124 assessment-service tests + 23 proctoring-service tests + 93 frontend tests + a fresh 38-check Python integration script all still pass unchanged |
| Real-time monitoring | Polling (5s), not Socket.IO | Unchanged — see §7 for why this is flagged as a gap, not silently left ambiguous |
| Notification integration for assessment events | None | Unchanged — see §8 |

**Bottom line:** the single most severe, platform-wide problem was that *nothing except assessment-service could compile*, which this phase fixes for all ten Java services. The assessment/proctoring feature set itself (templates, questions, assignment, the proctored exam, live monitoring, warnings, termination, scoring) was already substantially built and tested in the prior session and is **not** rebuilt here; this phase re-verifies it still works, fixes the platform-wide build blocker underneath it, and finds two additional real bugs while doing so (§4, §5).

---

## 2. Method

For every claim in this document:
- **"compiles"** means `mvn compile` (or `test-compile`) was actually run in that service's directory and its real output is what's reported — never inferred from git history or a prior report.
- **"tests pass"** means `mvn test` (or `pytest -q`, `npx vitest run`) was actually run and the reported numbers come from that run's own surefire/pytest/vitest output.
- **"live/E2E"** means a real service process was started, a real MongoDB Atlas scratch database was used, and real HTTP calls were made with `curl` — the scratch database was dropped afterward (confirmed by re-listing databases).
- A finding is marked **Unverified — infra unavailable** only when the reason is stated (no Docker/RabbitMQ, in this environment — see §9) and never presented as if it passed.

---

## 3. The build blocker: Spring Boot 4.1.1 across 10 Java services

On 2026-09-08 every service's `pom.xml` was bumped to `spring-boot-starter-parent 4.1.1`, but only `assessment-service` was actually migrated (in the prior session). The other nine did not compile at all. This phase fixed all of them. Four fixes recur across every servlet-based service, discovered and proven correct while migrating `assessment-service` and reapplied here; a fifth (§3.5) is new and specific to Spring Cloud Gateway.

### 3.1 Jackson 3 package rename
Spring Boot 4 ships Jackson 3 under the `tools.jackson.*` package instead of `com.fasterxml.jackson.*` (the `com.fasterxml.jackson.annotation.*` annotations package is unaffected and unchanged). Every file importing `com.fasterxml.jackson.databind.ObjectMapper`/`JsonNode`, or `com.fasterxml.jackson.core.JsonProcessingException`, failed to compile. Fixed in:

- Every service's `JwtAccessDeniedHandler.java` / `JwtAuthenticationEntryPoint.java` (all 8 servlet services)
- `application-service`: `client/JobServiceClient.java`, `client/UserServiceClient.java`, `consumer/AtsResultConsumer.java`, `outbox/OutboxEventFactory.java`
- `interview-service`: `client/ApplicationServiceClient.java`, `outbox/OutboxEventFactory.java`
- `job-service`: `service/JobEventPublisher.java`
- `resume-service`: `client/AtsServiceClient.java`, `outbox/OutboxEventFactory.java`
- `auth-service` test: `AuthControllerTest.java`

`JsonNode.asText()` no longer exists in Jackson 3 (`asString()` replaces it) — fixed everywhere it appeared. `JsonProcessingException` is a **checked** exception in Jackson 2 but `tools.jackson.core.JacksonException` (its Jackson 3 equivalent) is an **unchecked** `RuntimeException` — confirmed by decompiling the actual class in `jackson-core-3.1.4.jar`. Every `catch (JsonProcessingException e)` around a Jackson 3 `ObjectMapper` call was changed to `catch (JacksonException e)`; the three `OutboxEventFactory` classes and `resume-service`'s `AtsServiceClient` needed this.

### 3.2 MongoDB connection properties moved
Spring Boot 4 deprecated `spring.data.mongodb.uri` / `spring.data.mongodb.database` at **error level** (confirmed against the real `spring-boot-mongodb-4.1.1.jar` configuration metadata) — they are silently **not bound at all**, meaning every service would have connected to `localhost:27017` instead of the configured MongoDB Atlas cluster, with no error message. This is exactly the risk flagged going into this phase, and it was real.

The new home is `spring.mongodb.uri` / `spring.mongodb.database`. `spring.data.mongodb.auto-index-creation` is **not** deprecated and correctly stays under `spring.data.mongodb` — confirmed against the same metadata, so the fix is a structural split, not a flat rename:

```yaml
spring:
  mongodb:
    uri: ${MONGODB_ATLAS_URI}
    database: snaphire_X
  data:
    mongodb:
      auto-index-creation: true   # only where the service already had this
```

Applied to all 8 servlet services' `application.yml` (`gateway-service` has no MongoDB dependency; `assessment-service` already had this from the prior session).

### 3.3 The JWT filter double-registration bug (401 on every valid token)
Every service's `JwtAuthenticationFilter` is a plain `@Component`, which Spring Boot also auto-registers as a **second**, independent servlet filter *outside* the Spring Security chain. Under Spring Boot 4, that servlet-level copy now runs *before* the security chain's `SecurityContextHolderFilter`, which then resets the security context — so the in-chain copy of the same filter sees an empty context, decides the request is unauthenticated, and the in-chain copy is skipped entirely as "already filtered" (`OncePerRequestFilter`'s own de-duplication, keyed by filter *instance*, not by chain position). **A completely valid JWT was rejected on every one of the 8 servlet services.**

Fixed identically in every service's `SecurityConfig` by adding:
```java
@Bean
public FilterRegistrationBean<JwtAuthenticationFilter> jwtAuthenticationFilterRegistration(JwtAuthenticationFilter filter) {
    FilterRegistrationBean<JwtAuthenticationFilter> registration = new FilterRegistrationBean<>(filter);
    registration.setEnabled(false);
    return registration;
}
```
This disables only the redundant *servlet* registration; the filter still runs exactly once, in the right place, via `.addFilterBefore(...)` in the security chain itself.

**This is not a theoretical fix** — see §4 for a live, end-to-end proof against a real running server.

### 3.4 Test-annotation migration
`@MockBean`/`@SpyBean` moved to `@MockitoBean`/`@MockitoSpyBean` (`org.springframework.test.context.bean.override.mockito`), and `@WebMvcTest`/`@AutoConfigureMockMvc` moved to `org.springframework.boot.webmvc.test.autoconfigure`, which is a **separate Maven module** (`spring-boot-starter-webmvc-test`) no longer pulled in by `spring-boot-starter-test`. Of the 8 servlet services, only `auth-service` had a `@WebMvcTest`; fixed there (imports + pom dependency added) and previously in `assessment-service`.

### 3.5 Gateway-service: no available Spring Cloud release supports Spring Boot 4.1

This is a genuine, verified ecosystem-level incompatibility, not something fixable by editing application code:

- Spring Cloud 2023.0.1 (the pinned version) → `spring-cloud-commons` references `org.springframework.boot.web.context.WebServerInitializedEvent`, a class **removed** in Boot 4 (moved to `org.springframework.boot.web.server.context.WebServerInitializedEvent`) → `NoClassDefFoundError` at context startup.
- Tried 2024.0.0 → same commons-level reference to the removed class, same failure.
- Tried 2025.0.0 and 2025.0.1 (the newest release trains resolvable from this environment's Maven repository) → **same failure**. Spring Cloud has not yet published a release that accounts for Spring Boot 4's web-server-context package reorganization.

Since no combination of "gateway on Boot 4.1 + any Spring Cloud" compiles and starts, the working fix is the one Spring Cloud's own `CompatibilityVerifierAutoConfiguration` explicitly recommended once the version mismatch was exposed as a *runtime* check instead of a *compile* one: **gateway-service is pinned to Spring Boot 3.4.1 + Spring Cloud 2024.0.0** — the exact pairing Spring Cloud's compatibility verifier asked for. Every other service stays on 4.1.1. This is the one deliberate, justified exception to "consistent versions across services," made because the alternative is a gateway that cannot start at all. `GlobalErrorExceptionHandler.java` and the two `CustomServer*` security handlers were reverted to their original Boot-3/Jackson-2 form to match.

**Verified:** `mvn test` → 16/16 passing (10 full-context `GatewayApplicationTests` + 6 `SecurityConfigCorsTest`), including the full-context tests that actually start a reactive web server — proving the gateway now boots, not just compiles.

### 3.6 A pre-existing, unrelated bug found in the same file: `resume-service`'s JWT secret
While fixing `resume-service`'s `application.yml`, its `JWT_SECRET` fallback default was found to be a **different value** (`dGhpcy1pcy1hLXZlcnktc2VjdXJlLWFuZC1sb25nLXNlY3JldC1rZXktZm9yLWp3dC1zaWduYXR1cmUtZ2VuZXJhdGlvbg==`) from every other service's fallback (`8A4B6C9D2E1F30G5H7J9K1L2M4N6P8Q0R3S5T7V9W2X4Y6Z8A1B3C5D7E9F0G2H4`, matching `.env.example`). In normal operation `JWT_SECRET` is always set from `.env`, so this had no live effect — but it is a latent landmine (any environment that relies on the fallback would silently reject every token from every other service). Fixed to match.

### 3.7 Per-service final state

| Service | Boot version | Compiles | Tests | Notes |
|---|---|---|---|---|
| assessment-service | 4.1.1 | ✅ | **124/124** | From the prior session; re-verified unchanged in this phase |
| auth-service | 4.1.1 | ✅ | **6/6** | Also fixed the 401-vs-403 bug, §5 |
| user-service | 4.1.1 | ✅ | 0 tests (`src/test` does not exist) | Pre-existing gap |
| candidate-service | 4.1.1 | ✅ | 0 tests | Pre-existing gap |
| recruiter-service | 4.1.1 | ✅ | 0 tests | Pre-existing gap |
| job-service | 4.1.1 | ✅ | 0 tests | Pre-existing gap |
| application-service | 4.1.1 | ✅ | 0 tests | Pre-existing gap |
| interview-service | 4.1.1 | ✅ | 0 tests | Pre-existing gap |
| resume-service | 4.1.1 | ✅ | **7/7** | Also fixed JWT secret mismatch, §3.6 |
| gateway-service | **3.4.1** (deliberate exception, §3.5) | ✅ | **16/16** | Spring Cloud 2024.0.0 |
| proctoring-service (Python) | n/a | n/a | **23/23** | Unaffected by this phase; re-verified |
| ats-service (Python) | n/a | n/a | **32/32** | Unaffected; re-verified |
| ai-service / notification-service / email-worker (Node) | n/a | `tsc --noEmit` clean on all 3 | ai-service 5/5; notification-service and email-worker have **zero test files** | Pre-existing gap, out of scope for this phase (no assessment/proctoring code lives here) |
| frontend | — | `tsc -b` clean, `vite build` succeeds | **93/93** | Re-verified unchanged |

`user-service`, `candidate-service`, `recruiter-service`, `job-service`, `application-service`, and `interview-service` having **zero** test files each is a real, pre-existing test-coverage gap across roughly 60% of the platform's Java services — not something this phase introduced, but worth stating plainly rather than leaving implied by silence.

---

## 4. Live proof, not just tests: the JWT fix verified against a real running server

Per this phase's own rule ("do not claim tests passed unless they actually ran"), the filter fix in §3.3 was verified two ways:

1. **`mvn test`** on all 4 services with test suites — genuine passes, but note `auth-service`'s `AuthControllerTest` uses `@AutoConfigureMockMvc(addFilters = false)`, which **bypasses the security filter chain entirely** and would not have caught the double-registration bug even if the fix had been wrong.
2. **A real running `auth-service`**, started with `mvn spring-boot:run` against a genuine MongoDB Atlas scratch database (`snaphire_auth_phase16_smoketest`, dropped afterward — confirmed absent by re-listing databases), exercised with real `curl` requests:

```
POST /api/v1/auth/register  → 201, real user created
POST /api/v1/auth/login     → real access token issued
GET  /api/v1/auth/me  +Bearer <real token>  → 200 {full user object}   ← this is exactly the request the bug would have 401'd
GET  /api/v1/auth/me  (no token)            → 401 UNAUTHORIZED (see §5 — was 403 before this phase's second fix)
GET  /api/v1/auth/me  +Bearer garbage       → 401 UNAUTHORIZED
```

This is direct, live confirmation that a token issued by a genuinely running login endpoint is accepted by a genuinely running protected endpoint — the actual failure mode described going into this phase.

---

## 5. A second real bug found during that same live test: `auth-service` returned 403, not 401, for missing/invalid tokens

While proving §4, the "no token" and "garbage token" cases both returned **403 Forbidden**, not 401 Unauthorized. Investigating: `auth-service` is the **only** one of the 8 servlet services that never had `JwtAuthenticationEntryPoint`/`JwtAccessDeniedHandler` classes at all (confirmed by grep — every other service has both), so it fell back to Spring Security's bare default entry point, which returns 403 for unauthenticated requests instead of a proper 401.

**Why this matters beyond REST correctness:** the frontend's `apiClient` response interceptor (`frontend/src/api/client.ts`) only attempts a token refresh when it sees `error.response?.status === 401`. A user whose access token had genuinely expired would get 403 from `auth-service`, the interceptor would never fire, and they would appear to be logged out with no attempt to silently refresh — a real, user-facing bug, pre-existing and unrelated to the Spring Boot 4 migration, found only because this phase tested the live behavior instead of trusting a mocked test.

**Fixed:** added `JwtAuthenticationEntryPoint.java` and `JwtAccessDeniedHandler.java` to `auth-service` (identical in shape to every other service's) and wired them into `SecurityConfig` via `.exceptionHandling(...)`. Re-verified live: both cases now return 401 with the standard `{code: "UNAUTHORIZED", ...}` body (see §4's transcript). `mvn test` re-run afterward: still 6/6.

---

## 6. Assessment & proctoring feature audit (re-verification, not a rebuild)

The template/section/question/test-case CRUD, ATS-gated assignment, candidate attempt lifecycle (consent → verification photo → timed attempt → autosave → submit/auto-submit/terminate), objective auto-scoring, and the AI proctoring pipeline (YOLOv8 person/phone, MediaPipe gaze, `face_recognition` identity, evidence storage, risk scoring, cooldown-deduplicated events, auto-termination after N consecutive mismatches) were all built and tested in the prior session. This phase's job was to confirm none of that regressed once the platform-wide build fix landed, and to re-run the checks for real rather than assume:

- `assessment-service`: **124/124** unit + `@WebMvcTest` security tests, unchanged from before this phase's Java-wide fixes.
- `proctoring-service`: **23/23** Python unit tests (rules, gaze math, image decoding, the pipeline with fake detectors, the FastAPI layer's own JWT gate).
- A fresh run of the 38-assertion Python integration script (real running `assessment-service` + real running `proctoring-service` + a scratch MongoDB database, driven with the actual sample photos from `AI-Proctoring-System-main`) — **all 38 assertions still pass**, including: candidate view never exposes correct answers/grading guidance; a candidate cannot fetch another candidate's attempt (404); a recruiter cannot view another recruiter's evidence (403); the phone-detection cooldown records one event, not one per frame; the risk score is the exact sum of severity weights; three consecutive face-mismatch frames auto-terminate the attempt and the termination shows up on the recruiter's timeline with the auto-scored objective answer already computed.
- Frontend: **93/93**, `tsc -b` clean, production build succeeds.

Nothing here needed further changes; this section exists so "still works" is a verified statement, not an assumption carried over from a previous report.

### 6.1 IDOR / RBAC — what is actually tested

Genuinely covered by `assessment-service`'s test suite (not just described in a docstring):
- Candidate cannot fetch another candidate's assignment/attempt by ID → 404, never 403 (enumeration-safe, matching this codebase's own established convention).
- A recruiter cannot manage another recruiter's template/assignment/monitor data → 403 (ADMIN bypasses ownership by design).
- `@WebMvcTest` security tests exercise the **real** Spring Security filter chain (unlike `auth-service`'s controller test — see §4), proving role gates actually reject a CANDIDATE token on a RECRUITER-only route and vice versa.
- Candidates cannot self-report AI-only violation types (`PHONE_DETECTED` etc.) through the browser-event endpoint — enforced server-side, tested.

**Not tested anywhere in this codebase** (candidate/recruiter/job/application/interview/user services have zero tests, per §3.7): IDOR/RBAC on any of the non-assessment services. This is a real, stated gap — see §10.

---

## 7. Real-time monitoring: polling, not Socket.IO — a stated gap, not a silent one

Socket.IO **does** exist in this platform (`notification-service`, routed by the gateway at `/ws/notifications/**`, consumed by the frontend's `useJobSocket.ts`/`NotificationBell.tsx`) for job and notification events. The recruiter's live proctoring monitor built in the prior session does **not** use it — it polls `GET /api/v1/assessments/monitor/templates/{id}` every 5 seconds from the browser, which is simple, already verified working (§6), and sufficient at the documented ~8-candidates-per-proctoring-worker scale, but it is not what a literal reading of "verify the existing Socket.IO implementation... use Socket.IO if already implemented" asks for.

Making the monitor push-based over the existing Socket.IO infrastructure would require, at minimum: `assessment-service` publishing a RabbitMQ event on every proctoring event/status change (an outbox, matching this codebase's existing pattern in `interview-service`/`resume-service`), `notification-service` consuming it and re-emitting to a recruiter-scoped Socket.IO room, and the frontend swapping its poll loop for a socket listener. That is a real feature addition on the order of a day's work by itself, not a drop-in fix, and was not attempted in this pass so as not to ship a shallow, half-working real-time layer. **Recommended for the next phase** (see §11).

---

## 8. Notifications: not integrated for assessment/proctoring events — a stated gap

`notification-service` has zero references to assessment or proctoring anywhere in its source (confirmed by grep). None of the notification events listed in the original request (assessment assigned, deadline approaching, submitted, terminated, result available; candidate started/submitted, high-severity proctoring event, manual review required) exist yet. This depends on the same RabbitMQ-outbox wiring described in §7 and was not built in this pass for the same reason: a real implementation needs an idempotent consumer (this codebase's established pattern, e.g. `AtsResultConsumer`) to avoid duplicate notifications on RabbitMQ redelivery, and doing that shallowly would be worse than not doing it. **Recommended for the next phase.**

---

## 9. Environment & infrastructure — what could and could not be run

- **MongoDB Atlas**: real, reachable, used for every verification in this document via scratch databases (`snaphire_assessments_e2e_proctoring`, `snaphire_auth_phase16_smoketest`), each confirmed dropped afterward.
- **Docker Desktop**: `docker ps` fails in this environment (`failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`) — **Docker is not available here**. This means:
  - **RabbitMQ and Redis could not be started** (both run via `docker-compose.dev.yml`), so nothing that depends on them — the outbox/notification work in §7–8, `AssessmentAssignmentTransactionIT`'s real-replica-set MongoDB transaction test, and any full-stack E2E flow that touches job/application/interview services' RabbitMQ publishing — could be exercised live in this pass. `assessment-service`'s and `resume-service`'s and `auth-service`'s and `gateway-service`'s own test suites do not require RabbitMQ and were run for real regardless.
  - A genuine full end-to-end candidate/recruiter flow through the **gateway** (register → apply → shortlist → assign → proctored exam → monitor, all through port 8080 with every microservice running simultaneously) was **not** run in this pass. It requires starting all ten Java services plus Redis/RabbitMQ plus the Python services plus the frontend simultaneously, which is a multi-process orchestration exceeding what was practical to stand up and safely tear down (including the local ports each service claims) within this session. What **was** run live end-to-end: `auth-service` alone (§4–5) and the assessment+proctoring pair alone (§6, both already proven live in the prior session and re-confirmed here).
- Per this phase's own rule, this is reported as **not run**, not as "passed" or invented.

---

## 10. Consolidated gap list (things this phase did not fix, and why)

| Gap | Why not fixed here | Suggested next step |
|---|---|---|
| Real-time monitor uses polling, not Socket.IO | Genuine feature addition (RabbitMQ outbox + consumer + socket room + frontend rewrite), not a bug fix; shipping it shallow would be worse than not shipping it | Add an assessment-service outbox publisher for proctoring events, consumed by notification-service, re-emitted over the existing Socket.IO gateway route |
| No notifications for assessment/proctoring events | Same as above — needs the same outbox wiring to be done safely (idempotent consumer) | Same as above, plus notification templates for the 11 events listed in the original request |
| `user-service`, `candidate-service`, `recruiter-service`, `job-service`, `application-service`, `interview-service` have zero tests | Pre-existing, platform-wide, and out of proportion to a single phase; writing meaningful RBAC/IDOR/CRUD suites for 6 services from scratch is itself a multi-day effort | Prioritize IDOR/RBAC tests first (highest security value per test written), using `assessment-service`'s `AssessmentTemplateControllerSecurityTest` as the template |
| Full E2E across all 10 services + Redis + RabbitMQ + frontend, live, through the gateway | Docker unavailable in this environment (§9) | Run once Docker/RabbitMQ/Redis are available; the individual pieces (auth live, assessment+proctoring live) are already proven, so this is largely an orchestration exercise, not new engineering |
| Coding-question execution sandbox | Explicitly out of scope per this phase's own rules ("do not add unsafe code execution merely to claim coding support") | Coding/SQL/descriptive answers remain `PENDING_REVIEW` for manual recruiter grading, which is the correct, honest behavior without a sandbox |
| `notification-service` / `email-worker` have zero tests | Pre-existing, unrelated to assessment/proctoring | Lower priority than the assessment-adjacent services above |

---

## 11. Recommended next phase

1. **RabbitMQ outbox for assessment/proctoring events** (once Docker/RabbitMQ is available to develop and test against) — this single piece unblocks both the Socket.IO real-time monitor (§7) and assessment notifications (§8), and should be built once, correctly, rather than twice.
2. **IDOR/RBAC test coverage for the six untested services**, prioritized by how directly they sit on the assessment path: `application-service` (shortlisting/eligibility) and `job-service` first, then `user-service`/`candidate-service`, then `recruiter-service`/`interview-service`.
3. **A real, orchestrated end-to-end run** once Docker is available: all ten Java services + Redis + RabbitMQ + both Python services + the frontend, driven through the gateway, covering the full candidate and recruiter flows listed in the original request — with real pass/fail numbers reported the same way this document reports them.
