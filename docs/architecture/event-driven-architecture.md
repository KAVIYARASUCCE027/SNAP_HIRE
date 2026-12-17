# Event-Driven Architecture

SNAP_HIRE uses two messaging technologies, each for what it's actually good at:

- **RabbitMQ** — every one-shot business/domain event (job posted, application status changed,
  interview scheduled, assessment assigned, resume parsed), delivered via the transactional
  outbox pattern. See `docs/architecture/rabbitmq-topology.md` and
  `docs/architecture/outbox-pattern.md`.
- **Kafka** — the one high-frequency, continuous, per-attempt stream in the platform: proctoring
  events (AI violations, browser events, terminations) produced by assessment-service and consumed
  by notification-service for real-time recruiter alerts. See
  `docs/architecture/kafka-topology.md` for the full rationale.

Kafka is not a general-purpose replacement for RabbitMQ here, and RabbitMQ is not used for the
proctoring stream — each event's shape (one-shot fact vs. continuous ordered log) decided which
broker it belongs on.

## Event Naming Convention
RabbitMQ routing keys: `<domain>.<action>`, e.g. `assessment.assigned`, `application.submitted`,
`interview.scheduled`. Kafka's proctoring events reuse the same `eventType` field but namespaced
by their own topic instead of a routing key: `ProctoringEvent.<TYPE>` (e.g.
`ProctoringEvent.PHONE_DETECTED`).

## Standard Event Envelope
Every producer — regardless of which broker it publishes to — emits the same envelope shape, so a
consumer never needs to special-case the transport:
```json
{
  "eventId": "uuid",
  "eventType": "assessment.assigned",
  "eventVersion": 1,
  "occurredAt": "ISO-8601",
  "producer": "assessment-service",
  "correlationId": "uuid",
  "actorId": "uuid-or-null",
  "payload": {}
}
```

This is `AssessmentEventEnvelope` (and each other service's identically-shaped equivalent) on the
Java side, and the `EventEnvelope` TypeScript interface in notification-service on the consuming
side.
