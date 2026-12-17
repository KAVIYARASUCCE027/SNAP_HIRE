# Proctored Assessments Architecture

## Responsibilities
Recruiters assign a published assessment to selected shortlisted candidates, candidates take it
in the browser under AI webcam proctoring, and recruiters watch every attempt live — with the
power to warn or terminate.

The detection pipeline is the standalone **AI-Proctoring-System** (YOLOv8 person/phone detection,
MediaPipe Face Mesh gaze tracking, `face_recognition` identity matching) ported from a desktop
OpenCV loop into a stateless web service.

## Services
| Service | Stack | Owns |
|---|---|---|
| `assessment-service` (8093) | Spring Boot 4, MongoDB `snaphire_assessments` | Attempts, answers, scoring, every proctoring record, authorization |
| `proctoring-service` (8094) | FastAPI, OpenCV, ultralytics, mediapipe, face_recognition | Nothing — analyses one image per request |

`proctoring-service` is internal: it is not routed by the gateway and accepts only a system token
(`sub: system:*`, `role: ADMIN`). Candidates' frames always pass through `assessment-service`
first, which checks the attempt belongs to the caller and is still running.

## Flow
```
Recruiter                    Candidate browser                 assessment-service            proctoring-service
─────────                    ─────────────────                 ──────────────────            ──────────────────
Applications → select ──► POST /assignments/bulk ─────────────► eligibility gate, assignments
                             My Assessments → Start
                             consent ─────────────────────────► attempt NOT_STARTED (no timer)
                             verification photo ──────────────► /proctoring/reference ───────► /analyze/reference
                                                                store 128-d face encoding ◄── (1 face, no phone)
                             Begin (full screen) ─────────────► ACTIVE, deadline fixed server-side
                             answers (autosave) ──────────────► $set answers.<questionId>
                             webcam still every 5 s ──────────► /proctoring/frames ──────────► /analyze/frame
                                                                events + evidence + risk  ◄── violations
                             tab switch / blur / full-screen /
                             copy-paste / camera lost ────────► /proctoring/events
Monitor (polls 5 s) ◄──────────────────────────────────────────  overview, snapshots, timeline
Warn / Terminate ──────────────────────────────────────────────► queued warning / finalize TERMINATED
                             next frame response ◄─────────────  warning text / terminated
```

## Detection rules (proctoring-service `app/analyzer/rules.py`)
| Event | Severity | Condition |
|---|---|---|
| `PHONE_DETECTED` | HIGH | YOLO class 67 (cell phone), confidence ≥ 0.35 |
| `MULTIPLE_PERSONS` | HIGH | > 1 YOLO person or > 1 face |
| `FACE_MISMATCH` | HIGH | frontal face, distance to reference ≥ 0.50 |
| `NO_FACE` | MEDIUM | no face in view |
| `LOOKING_AWAY` | LOW | nose offset from eye-corner midpoint > 18% of eye distance |
| `TAB_SWITCH`, `FULLSCREEN_EXIT`, `COPY_PASTE` | MEDIUM | reported by the exam page |
| `WINDOW_BLUR` | LOW | reported by the exam page |
| `CAMERA_UNAVAILABLE` | HIGH | reported by the exam page |

Identity is only judged on frontal faces: on the original project's sample images the verified
candidate turned ~45° scored 0.50 against their own photo (frontal: 0.21–0.26), which would have
counted as an impostor.

Every detector is optional — if `face_recognition`/dlib or `mediapipe` cannot load, the service
still starts, `/health` reports the missing capability, and that check is skipped rather than
producing false violations.

## Policies (`proctoring.*` in assessment-service `application.yml`)
- **Frame interval** 5 s; the monitor marks a feed **stale** after 20 s without a frame.
- **Cooldown**: the same AI event is recorded at most once per 10 s (browser events: 2 s), each
  with the frame as evidence. The candidate is still warned on every detection.
- **Auto-terminate** after 3 consecutive impostor frames (the original system's "exit after 3
  unknown faces"); `face-mismatch-terminate-threshold: 0` disables it.
- **Risk score** = Σ severity weights (HIGH 10, MEDIUM 5, LOW 2), capped at 100; ≥ 40 is flagged.

## Data (MongoDB)
- `assessment_attempts` — lifecycle, server deadline, `answers` map, auto score.
- `proctoring_sessions` (`_id` = attemptId) — reference encoding (never returned by any API),
  counters, last analysis, queued recruiter warnings. Changed only via atomic `$set/$inc/$push`.
- `proctoring_events` — the timeline.
- `proctoring_evidence` — JPEGs: `REFERENCE`, `VIOLATION`, and one overwritten `LATEST` per attempt.

## Scaling note
A frame takes ~0.6 s on CPU (face encoding dominates; ~0.12 s when identity is skipped), and the
detectors are serialised per process. One uvicorn worker comfortably serves ~8 simultaneous
candidates at a 5 s interval — add `--workers N` (each loads its own models) for larger cohorts.

## Scoring
Single-choice and multiple-select questions are auto-scored at submission (multiple-select is
all-or-nothing, negative marks apply to wrong answers, total floored at 0). Coding, SQL and
descriptive answers are marked `PENDING_REVIEW` for the recruiter — there is no code-execution
sandbox yet.

## Notifications
assessment-service now has its own transactional outbox (`outbox_events` collection,
`OutboxEventFactory`/`OutboxPublisher`), following the exact same pattern already established by
application-service/interview-service/resume-service: an `AssessmentAssigned` event is written in
the same MongoDB transaction as the `AssessmentAssignment` itself (see
`AssessmentAssignmentService#assignSingle`, the single call site both single- and bulk-assign go
through), then swept every 5s onto the shared `snaphire.events` topic exchange with routing key
`assessment.assigned`. notification-service binds `assessment.#` to its existing queue and turns
it into a candidate-facing "New Assessment Assigned" notification (`processAssessmentEvent`),
delivered the same way every other notification type already is — stored, and pushed live over
the existing Socket.IO connection if the candidate is online.

While wiring this, two pre-existing bugs were found and fixed in notification-service: `GET
/notifications` returns `{content, page, ...}` but the frontend expected a bare array (it would
have thrown on render, for every notification type, not just this new one), and neither the REST
response nor the Socket.IO push included a plain `id` field the frontend's "mark as read" flow
needs (Mongoose's `notificationId` was never mapped to it). Both fixed via a single `toApiShape`
mapper used everywhere a notification leaves the service.

## Real-time recruiter alerts (Kafka)
Every `ProctoringEvent` (AI violation, browser event, recruiter warning, termination) is published
to Kafka topic `proctoring.events`, keyed by `attemptId`, right after `ProctoringRecorder.recordEvent`
saves it to Mongo (see `ProctoringEventPublisher`). notification-service consumes this topic
(`consumers/proctoringEventsConsumer.ts`) and pages the assigning recruiter
(`assignedByRecruiterId`, denormalized into the Kafka payload the same way `AssessmentAssigned`
denormalizes `candidateName`/`jobTitle`) for the violation types serious enough to interrupt them —
`MULTIPLE_PERSONS`, `PHONE_DETECTED`, `FACE_MISMATCH`, `CAMERA_UNAVAILABLE`, `ATTEMPT_TERMINATED`
— rather than for every glance-away or tab-switch, which still reach the timeline and the monitor
but not a notification.

This is deliberately **not** routed through the same RabbitMQ outbox as `AssessmentAssigned`. That
outbox exists to guarantee a one-shot business event is never lost — it's written in the same Mongo
transaction as the entity it describes. A proctoring event is different: the durable copy already
exists (the Mongo `proctoring_events` row, written a line earlier in the same method) before Kafka
is ever touched, this is a continuous per-attempt stream rather than a single occurrence, and the
value Kafka adds is fan-out to independent real-time consumers with replay — not durability of the
one-and-only copy. So the publish is intentionally best-effort: a Kafka outage can only ever delay
or drop the recruiter's *notification* for one event, never the event itself or the candidate's
exam flow (bounded by `spring.kafka.bootstrap-servers` + a 2s `max.block.ms`, see `KafkaConfig`).
See `docs/architecture/kafka-topology.md` for the full producer/consumer/topic layout and why this
one path uses Kafka while everything else in the platform stays on RabbitMQ.

## Known gaps
The recruiter monitor's live *overview* (candidate list, risk scores, frame thumbnails) is still
**polling** (5s) — Kafka above only covers the supplementary alert-on-violation path, not a full
push-based replacement of `proctoringMonitorService.overview()`. A future consumer could use the
same `proctoring.events` topic to drive that over a WebSocket instead of polling; see
`docs/testing/phase-16-proctoring-audit.md` §7 for what that would take.
