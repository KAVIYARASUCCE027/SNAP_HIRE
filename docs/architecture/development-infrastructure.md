# Development Infrastructure

SNAP_HIRE requires a hybrid infrastructure approach for local development.

## Topology

```
                    SNAP_HIRE
                        │
             ┌──────────┴──────────┐
             │                     │
       External                  Local
             │                     │
             ▼          ┌──────────┼──────────┐
      MongoDB Atlas     Redis  RabbitMQ    Kafka
```

## Rationale
- **MongoDB Atlas (External)**: Using Atlas during development perfectly mirrors production configurations and capabilities (like Change Streams, if needed) without the overhead and complexity of running a replica set locally via Docker.
- **Redis, RabbitMQ & Kafka (Local)**: These services are stateless (or ephemeral in nature for our use case) and running them via Docker locally provides a fast, reproducible environment with minimal configuration drift. Kafka backs only the proctoring-event stream (see
  `docs/architecture/kafka-topology.md`) and is the one container in this list you can leave
  stopped unless you're exercising that specific path — every other feature works without it.

## Environments
- **Development**: MongoDB Atlas + Local Redis/RabbitMQ/Kafka.
- **Production**: (Future) Fully managed infrastructure (e.g., ElastiCache, Amazon MQ, Confluent Cloud/MSK).
