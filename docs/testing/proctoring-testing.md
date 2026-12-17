# Testing the Proctored Assessment Workflow

How to run every test suite that touches assessments and proctoring, and what each one actually proves. See [phase-16-e2e-results.md](./phase-16-e2e-results.md) for the last real run's numbers, and [phase-16-proctoring-audit.md](./phase-16-proctoring-audit.md) for the full audit this was written alongside.

## Unit / integration suites

```bash
# Java — assessment-service (124 tests): scoring, eligibility, template locking, attempt
# lifecycle, proctoring recorder/service logic, and two @WebMvcTest classes that exercise the
# REAL Spring Security filter chain (not a bypassed one) for RBAC/IDOR.
cd Services-folder/assessment-service && mvn test

# Python — proctoring-service (23 tests): gaze math, the frontal-only identity rule, image
# decoding/validation, the pipeline with fake detectors, and the FastAPI layer's own system-token gate.
cd Services-folder/proctoring-service && .venv/Scripts/python.exe -m pytest -q

# Frontend (93 tests, includes the assessment/monitor/exam pages added alongside proctoring)
cd frontend && npx vitest run
```

`assessment-service` also has a real-MongoDB integration test, `AssessmentAssignmentTransactionIT`, that proves the atomic template-lock-plus-first-assignment behavior against a genuine replica set. It needs Docker (`scripts/run-integration-tests.sh` starts and initiates a throwaway single-node replica set via the plain `docker` CLI, not Testcontainers — see that script's own comment for why). **Not run in the Phase 16 pass**: Docker is unavailable in that environment (see the audit, §9). Run it explicitly once Docker is available:
```bash
Services-folder/assessment-service/scripts/run-integration-tests.sh
```

## Live, end-to-end proof (not mocked)

Two live checks exist and were both re-run clean during Phase 16, each against a real MongoDB Atlas **scratch** database that is dropped immediately afterward:

1. **The JWT filter fix** — starts a real `auth-service`, registers a real user, logs in for a real token, and calls a protected endpoint with it. This is the only way to catch the double-servlet-filter-registration bug from §3.3 of the audit, because `AuthControllerTest` disables the security chain entirely (`@AutoConfigureMockMvc(addFilters = false)`) and would pass even if the fix were wrong.
2. **The full proctored-exam flow** — starts a real `assessment-service` + a real `proctoring-service`, and drives 38 assertions through actual HTTP calls using the sample photos shipped with `AI-Proctoring-System-main`: template authoring → publish → assignment → consent → a rejected two-person verification photo → an accepted one → the timer starting → an autosaved answer → a phone frame producing exactly one cooldown-deduplicated `PHONE_DETECTED` event with evidence → a recruiter warning delivered exactly once → three consecutive impostor frames auto-terminating the attempt with the objective answer already auto-scored and the termination on the timeline → every IDOR check (another candidate, another recruiter) rejected.

Neither script is checked into the repo (they read real `.env` secrets and were written as scratch verification tooling); the second script's logic is what the Python tests in `proctoring-service`/`ats-service` and the `AssessmentAttemptServiceTest`/`ProctoringServiceTest` Java suites cover in isolation — the live run's value is proving those units are wired together correctly against real MongoDB and real ML models, not that any one unit is correct in isolation.

## What "passing" does and doesn't prove here

- A `@WebMvcTest` security test proves a role gate rejects the wrong role **through the real filter chain** — this is what caught nothing wrong in `assessment-service` (it was written correctly from the start) but is exactly the kind of test that would have caught the auth-service double-filter-registration bug, had one existed there. It does not.
- A plain Mockito service-layer test (most of `assessment-service`'s 124) proves business logic is correct assuming Spring Security already did its job — it says nothing about whether a request would actually reach that code with the right identity attached.
- `mvn test` passing on a service with zero test files (`user-service`, `candidate-service`, `recruiter-service`, `job-service`, `application-service`, `interview-service` — see the audit, §3.7) means **only that the code compiles**, nothing about correctness. Treat `BUILD SUCCESS` on those six as "not broken," never as "verified."
