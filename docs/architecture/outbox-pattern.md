# Outbox Pattern Architecture

To ensure reliable domain event publishing, SNAP_HIRE uses the Outbox Pattern for critical domain transactions.

## Architecture

```
Business Operation
       ↓
Database Transaction
       ├── Save Business Entity (e.g., Application)
       └── Save Outbox Event (e.g., application.submitted.v1)
       ↓
Commit Transaction
       ↓
Outbox Publisher (Async Worker)
       ↓
RabbitMQ
```

## Why Outbox?
This pattern prevents dual-write problems such as:
1. Database succeeds, but RabbitMQ publish fails (lost event).
2. RabbitMQ publish succeeds, but database transaction fails/rolls back (phantom event).

By participating in the same database transaction, the business state and the outbox event are saved atomically. The publisher guarantees at-least-once delivery to the message broker.

*Note: Do NOT implement the Outbox Pattern in Phase 1. This document serves as the architectural blueprint for later phases.*
