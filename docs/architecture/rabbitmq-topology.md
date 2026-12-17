# RabbitMQ Topology

RabbitMQ carries every one-shot business/domain event in the platform — job posted, application
submitted or changed status, interview scheduled, assessment assigned, resume parsed. The one
exception is the high-frequency proctoring-event stream, which uses Kafka instead — see
`docs/architecture/kafka-topology.md` for why that one path is split out.

## Actual topology

```
                                    snaphire.events (topic exchange, durable)
                                                  │
        ┌───────────────┬───────────────┬────────┴────────┬──────────────────┐
        │               │               │                 │                  │
   application.*    interview.*      job.*          assessment.*        resume.* (routing keys)
        │               │               │                 │                  │
        └───────────────┴───────────────┴────────┬────────┴──────────────────┘
                                                   │
                                bound with routing keys `application.#`,
                                `interview.#`, `job.#`, `assessment.#`
                                                   ▼
                                snaphire.notification.events (queue)
                                                   │
                                                   ▼
                                        notification-service
                                (idempotent consumer — dedups by eventId
                                 in the ProcessedEvent collection)
                                                   │
                                        on failure: nack, no requeue
                                                   ▼
                                snaphire.events.dlx → snaphire.events.dlq
```

- **Exchange:** `snaphire.events`, a durable topic exchange declared idempotently by every
  producing service (application-service, interview-service, job-service, assessment-service,
  resume-service each declare the same exchange in their own `RabbitMQConfig` — RabbitMQ's declare
  is a no-op when the name/type/durability already match, so this is additive, not a race).
- **Producers → outbox pattern:** every producer writes its own `outbox_events` Mongo collection in
  the *same transaction* as the entity the event describes, then a `@Scheduled` `OutboxPublisher`
  sweeps `PENDING` rows onto the exchange every 5s (retried up to 3 times, then marked `FAILED`).
  See `docs/architecture/outbox-pattern.md` for the full mechanics and why this beats publishing
  directly inside the request that changed the entity.
- **Routing keys:** `<domain>.<event>`, e.g. `assessment.assigned`, `application.submitted`,
  `interview.scheduled` — set per-event-type in each service's own `OutboxPublisher.getRoutingKey`.
- **Consumer:** notification-service's single queue `snaphire.notification.events`, bound to
  `application.#`, `interview.#`, `job.#`, and `assessment.#`. One `channel.consume` callback
  dispatches by `event.producer`, checks `ProcessedEvent` for the `eventId` before doing anything
  (idempotent — a redelivered message is a no-op), then `ack`s. A `job-service` `JobPublished`
  event skips Mongo entirely and broadcasts straight over Socket.IO (`broadcastNewJob`) since it's
  a live discovery feed, not a personal notification.
- **Dead-lettering:** the queue is declared with `x-dead-letter-exchange: snaphire.events.dlx`; a
  processing error `nack`s with `requeue: false`, routing the message to `snaphire.events.dlq`
  instead of looping forever or blocking the queue.

## Event envelope

Every producer emits the same shape (`AssessmentEventEnvelope` in Java, `EventEnvelope` in
notification-service's TypeScript) — one contract regardless of which service produced it:

```json
{
  "eventId": "uuid",
  "eventType": "assessment.assigned",
  "eventVersion": 1,
  "occurredAt": "ISO-8601",
  "producer": "assessment-service",
  "correlationId": "uuid",
  "actorId": "recruiter-id-or-null",
  "payload": {}
}
```
