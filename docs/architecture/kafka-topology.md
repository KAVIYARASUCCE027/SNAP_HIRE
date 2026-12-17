# Kafka Topology

Kafka backs exactly one path in this platform: the proctoring-event stream produced by
`assessment-service` and consumed by `notification-service`. Every other domain event
(`AssessmentAssigned`, `ApplicationSubmitted`, `InterviewScheduled`, etc.) stays on RabbitMQ — see
`docs/architecture/rabbitmq-topology.md` and `docs/architecture/outbox-pattern.md`.

## Why this one path, and not the others

| | RabbitMQ (outbox) | Kafka (this doc) |
|---|---|---|
| Shape of the data | One-shot business events (an assignment was created, an application changed status) | A continuous, ordered, per-attempt telemetry stream (every violation/warning/termination during an exam) |
| Durability guarantee | Must never be lost — the outbox row is written in the *same Mongo transaction* as the entity it describes, then swept onto RabbitMQ | The durable copy already exists (Mongo `proctoring_events`, written immediately before this is published) — Kafka's job is fan-out, not being the one-and-only copy |
| What justifies the extra infrastructure | Guaranteed at-least-once delivery of a business fact | An ordered, replayable, multi-consumer log — a future audit/analytics/dashboard-push consumer can subscribe independently without assessment-service knowing or caring |
| Failure mode if the broker is down | Retried by the outbox poller until it succeeds (`OutboxPublisher`, max 3 retries then `FAILED`) | Best-effort: the event stays correctly recorded in Mongo; only its real-time notification is delayed or missed for that one event |

Both are legitimate, established messaging technologies used for what each is actually good at —
this project does not use Kafka as a second, parallel implementation of what RabbitMQ already does
well, and does not force the reverse either.

## Topic

**`proctoring.events`** — 6 partitions, replication factor 1 (single-broker dev setup; bump
replication in a multi-broker deployment).

- **Producer:** `assessment-service` (`ProctoringEventPublisher`), called from
  `ProctoringRecorder.recordEvent` — the single method every `ProctoringEvent` (AI-detected
  violation, browser event, recruiter warning, automatic or manual termination) is written through.
- **Partition key:** `attemptId` — every event for one candidate's one attempt lands on the same
  partition, so a consumer sees them in the order they actually occurred without needing to
  reorder by timestamp.
- **Consumer:** `notification-service` (`consumers/proctoringEventsConsumer.ts`), consumer group
  `notification-service-proctoring`.

## Message envelope

Identical shape to the RabbitMQ outbox's `AssessmentEventEnvelope` / the frontend-facing
`EventEnvelope` TypeScript type — one envelope shape platform-wide regardless of transport:

```json
{
  "eventId": "uuid",
  "eventType": "ProctoringEvent.PHONE_DETECTED",
  "eventVersion": 1,
  "occurredAt": "2026-09-16T10:00:00Z",
  "producer": "assessment-service",
  "correlationId": "attempt-id",
  "actorId": null,
  "payload": {
    "attemptId": "...",
    "assignmentId": "...",
    "templateId": "...",
    "candidateId": "...",
    "assignedByRecruiterId": "...",
    "type": "PHONE_DETECTED",
    "severity": "HIGH",
    "source": "AI",
    "message": "Mobile phone detected",
    "evidenceId": "..."
  }
}
```

`assignedByRecruiterId` is denormalized into the payload by the producer (one
`AssessmentAssignmentRepository.findByAssignmentId` lookup per event) — the same trick
`OutboxEventFactory.saveAssessmentAssignedEvent` already uses for `candidateName`/`jobTitle`, so
the consumer never needs a synchronous call back to assessment-service just to know who to notify.

## Consumer behavior

`notification-service` only turns a subset of event types into a recruiter notification —
`MULTIPLE_PERSONS`, `PHONE_DETECTED`, `FACE_MISMATCH`, `CAMERA_UNAVAILABLE`, `ATTEMPT_TERMINATED`
(`ALERT_WORTHY_PROCTORING_TYPES` in `notificationService.ts`). Lower-severity events (a glance
away, a brief tab switch) still exist on the timeline and the monitor page — they just don't page
anyone. Idempotency reuses the same `ProcessedEvent` collection/eventId-dedup guard the RabbitMQ
consumer already uses (`consumers/index.ts`) — one dedup mechanism, transport-agnostic.

A processing error is logged and the message is skipped rather than retried or dead-lettered —
Kafka's consumer API doesn't offer RabbitMQ's per-message nack/DLQ, and this stream's own
best-effort contract (see `docs/architecture/proctoring-architecture.md`) means that's an
acceptable trade: the authoritative record is never at risk, only this one alert.

## Local development

`docker-compose.dev.yml` runs a single-node Kafka broker in KRaft mode (no separate Zookeeper
container) with its JVM heap capped at 256MB via `KAFKA_HEAP_OPTS`, on port 9092. It is **optional**
— every feature in this platform except the real-time proctoring alert works with it stopped;
start it only when you're actually exercising that path, since it's one more JVM competing for
memory alongside Mongo, RabbitMQ, and the ~10 Java services. `run-dev.ps1` leaves it stopped
unless you pass `-WithKafka`. When it is up, assessment-service creates `proctoring.events` with its
6 partitions at startup, and notification-service connects whenever the broker becomes reachable
(it retries in the background, at most every 2 minutes), so start order does not matter.

`KAFKA_BOOTSTRAP_SERVERS` (default `localhost:9092`) configures both sides:
assessment-service's `spring.kafka.bootstrap-servers` and notification-service's
`config/kafka.ts`.

## Inspecting the topic (Kafka UI)

`docker-compose.dev.yml` also runs [Kafka UI](https://github.com/provectus/kafka-ui)
(`provectuslabs/kafka-ui`) at **http://localhost:8090** — a web console for browsing topics,
tailing `proctoring.events` message-by-message, and inspecting the
`notification-service-proctoring` consumer group's lag. It's a pure dev convenience with nothing
in the app depending on it; start it only when you actually want to look inside the topic:

```bash
docker compose -f docker-compose.dev.yml up -d kafka kafka-ui
```

The broker itself only advertises `localhost:9092` for host processes (where
assessment-service/notification-service actually run) — Kafka UI runs *inside* the Docker network,
so it connects over a second, container-only listener at `kafka:29092` instead (see the `kafka`
service's `KAFKA_LISTENERS`/`KAFKA_ADVERTISED_LISTENERS` in the compose file). You don't need to
touch this — it's already wired up — but it's the reason the broker declares two listeners instead
of one.
