# Assessment Service API Documentation

**Base URL:** `/api/v1/assessments`
**Port:** `8093` (Internal) / `8080` (Gateway)
**Authentication:** Required for all operations (JWT bearer token). No public/`permitAll()` endpoints beyond `/actuator/**`.

Every non-2xx response follows the platform's [standard error contract](./error-contract.md). Success responses are wrapped as `{ "data": ..., "traceId": "..." }`.

---

## Templates — recruiter/admin only (`AssessmentTemplateController`)

All endpoints below require `ROLE_RECRUITER` or `ROLE_ADMIN`; ownership of the specific template is re-checked in the service layer on every call (an ADMIN token bypasses ownership, a RECRUITER token does not).

| Method | Path | Purpose |
|---|---|---|
| POST | `/templates` | Create a template (starts as `DRAFT`) |
| GET | `/templates/mine?page&size&search&status&sort&direction` | List the caller's own templates — real server-side filtering/sorting/pagination |
| GET | `/templates/{templateId}` | Fetch one template, full content (recruiter-side; never candidate-safe redaction) |
| PUT | `/templates/{templateId}` | Update title/description/instructions/duration/languages/settings — rejected with 409 if the template is locked (has assignments) or archived |
| POST | `/templates/{templateId}/publish` | `DRAFT → PUBLISHED`; validates structural completeness (every question type's own requirements — see below) |
| POST | `/templates/{templateId}/archive` | `→ ARCHIVED`; can no longer be published or assigned |
| POST | `/templates/{templateId}/clone` | Deep-copies into a new, fully-editable `DRAFT` (fresh IDs throughout) |
| POST | `/templates/{templateId}/sections` | Add a section |
| PUT / DELETE | `/templates/{templateId}/sections/{sectionId}` | Update / delete a section |
| PUT | `/templates/{templateId}/sections/reorder` | Reorder sections (`{"orderedIds": [...]}`) |
| POST | `/templates/{templateId}/sections/{sectionId}/questions` | Add a question (`SINGLE_CHOICE`, `MULTIPLE_SELECT`, `CODING`, `DEBUGGING`, `SQL`, `DESCRIPTIVE`) |
| PUT / DELETE | `.../questions/{questionId}` | Update / delete a question |
| PUT | `.../questions/reorder` | Reorder questions within a section |
| POST / PUT / DELETE | `.../questions/{questionId}/test-cases/...` | Coding-question test cases (`hidden: true/false`) |

**Publish validation** (409 `ASSESSMENT_NOT_ELIGIBLE` with every violation joined into one message, split back into a list by the frontend): duration set, at least one section, every section has questions, every question has marks > 0, and per type — `SINGLE_CHOICE` needs ≥2 options and exactly one correct; `MULTIPLE_SELECT` needs ≥2 options and ≥1 correct; `CODING`/`DEBUGGING` need a problem statement, ≥1 test case, and an allowed-languages list (question- or template-level); `SQL` needs schema + seed data + expected-result query; `DESCRIPTIVE` has no extra requirement.

**Locking**: once any `AssessmentAssignment` exists against a template, it becomes immutable (`locked: true`) via an atomic, race-free MongoDB conditional update — a concurrent edit racing the first assignment gets `409 CONCURRENT_MODIFICATION`, not silent data loss. Clone to keep editing.

---

## Assignment (`AssessmentAssignmentController`)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/assignments` | RECRUITER/ADMIN | Assign one template to one candidate's application |
| POST | `/assignments/bulk` | RECRUITER/ADMIN | Assign to many applications; each is independently re-checked, one failure never blocks the rest |
| GET | `/assignments/me?page&size` | CANDIDATE | The caller's own assignments — `candidateId` comes only from the token |
| GET | `/assignments/{assignmentId}` | CANDIDATE | One assignment; 404 (never 403) if it belongs to someone else |

**The eligibility gate** (`AssessmentEligibilityService`, the single source of truth, called from nowhere else) independently re-verifies, against live data from `application-service`/`job-service` — never trusting the request body: the application exists and the recruiter owns its job; the ATS scan reached a terminal outcome; `application.status == SHORTLISTED`; no existing non-terminal assignment for the same template+candidate. A 409 `ASSESSMENT_NOT_ELIGIBLE` names which condition failed.

---

## Candidate attempt — the proctored exam (`AssessmentAttemptController`, all `ROLE_CANDIDATE`)

| Method | Path | Purpose |
|---|---|---|
| POST | `/assignments/{assignmentId}/attempts` `{consentGiven}` | Creates a `NOT_STARTED` attempt (timer not running) or resumes the open one |
| POST | `/attempts/{attemptId}/proctoring/reference` `{image}` | Verification photo → forwarded to proctoring-service |
| POST | `/attempts/{attemptId}/begin` | Starts the server-side timer (`ACTIVE`); requires verification to have already succeeded |
| GET | `/attempts/{attemptId}` | Current workspace state (questions only while `ACTIVE`) |
| PUT | `/attempts/{attemptId}/answers` `{questionId, ...}` | Autosave one answer; rejected once the attempt is no longer `ACTIVE` or the deadline has passed |
| POST | `/attempts/{attemptId}/submit` | Ends the attempt; idempotent |
| POST | `/attempts/{attemptId}/proctoring/frames` `{image}` | One webcam still → proctoring-service analysis |
| POST | `/attempts/{attemptId}/proctoring/events` `{type, detail?}` | Browser-reported event (`TAB_SWITCH`, `WINDOW_BLUR`, `FULLSCREEN_EXIT`, `COPY_PASTE`, `CAMERA_UNAVAILABLE` only — AI-only types are rejected 400) |

Ownership is enforced by matching the token's candidate id against the attempt/assignment, not by trusting a path parameter; a mismatch is a 404, never a 403 (enumeration-safe, per this codebase's own convention).

**Server-authoritative timer**: `scheduledDeadline` is computed once at `begin` (server clock + template duration, capped at the assignment's own expiry) and never recomputed from the client. Every remaining-time check is `scheduledDeadline - Instant.now()`; a refresh or a changed device clock changes nothing.

**Candidate-safe question view**: every question returned to a candidate is `AssessmentQuestionCandidateView` — a type that structurally cannot carry `correct` flags, hidden test cases, reference SQL, or grading guidance (they are not fields on the type, not values omitted by convention).

---

## Recruiter live monitor (`ProctoringMonitorController`, all RECRUITER/ADMIN)

| Method | Path | Purpose |
|---|---|---|
| GET | `/monitor/templates/{templateId}` | Every assigned candidate: status, progress, risk score, feed status |
| GET | `/monitor/attempts/{attemptId}` | Full drill-down: proctoring timeline with evidence, answer review with correct options and grading guidance |
| GET | `/monitor/attempts/{attemptId}/snapshot` | The most recent webcam frame |
| GET | `/monitor/evidence/{evidenceId}` | One evidence image (reference / violation / latest) |
| POST | `/monitor/attempts/{attemptId}/warnings` `{message}` | Queues a warning, delivered to the candidate on their next frame/event round trip |
| POST | `/monitor/attempts/{attemptId}/terminate` `{reason}` | Ends the attempt immediately; answers so far are kept for review |

Template ownership is re-checked on every call the same way as the Templates controller. **This is currently a polling API** — the frontend re-fetches `/monitor/templates/{templateId}` every 5 seconds; there is no Socket.IO push for these events yet (see the Phase 16 audit, §7, for why and what the recommended fix looks like).

---

## State machines

**Assignment**: `ASSIGNED → AVAILABLE → VERIFICATION_PENDING → IN_PROGRESS → {SUBMITTED | AUTO_SUBMITTED | TERMINATED} `, with `EXPIRED`/`CANCELLED` reachable from any open state (`EXPIRED` swept by `AttemptExpiryScheduler` every 30s) and `EVALUATED` set once a recruiter finishes manual review. A candidate can never change this directly — every transition is a side effect of an attempt-lifecycle call or the scheduler.

**Attempt**: `NOT_STARTED → ACTIVE → SUBMITTING → {SUBMITTED | TERMINATED}`. `SUBMITTING` is a transient, atomically-claimed state (`ACTIVE → SUBMITTING` via a single conditional MongoDB update) that makes concurrent submit / timeout / terminate calls resolve to exactly one winner — an attempt can never end up scored twice or both submitted and terminated.
