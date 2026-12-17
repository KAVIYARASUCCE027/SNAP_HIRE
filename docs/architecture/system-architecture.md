# System Architecture

SNAP_HIRE is a microservices-based hiring platform.

## Architecture Overview
The system uses the following layers:

1. **Client Layer**: React + Vite SPA.
2. **Gateway Layer (Port 8080)**: Spring Cloud Gateway. It handles routing, CORS, token validation (future), rate limiting (future), and correlation IDs. It is the sole public HTTP entry point. No business logic resides here.
3. **Core Services**: Spring Boot + Java 21 applications managing the hiring domain (Auth, User, Candidate, Job, Application, Interview).
4. **Async/Realtime Services**: Node.js + Express applications for non-core domain operations (Notifications, Chat, Resume parsing).
5. **Infrastructure**:
   - MongoDB Atlas (Primary Datastore)
   - Redis (Caching, Rate Limiting)
   - RabbitMQ (Asynchronous Event Broker — one-shot business/domain events)
   - Kafka (Event Stream — the proctoring-event stream only; see
     `docs/architecture/kafka-topology.md`)

## Key Principles
- **Database-per-service**: Services do not share databases.
- **API First**: Services communicate via REST APIs (synchronous), RabbitMQ events (asynchronous
  business events), or Kafka (the asynchronous proctoring-event stream).
- **Stateless Services**: Any state is stored in MongoDB or Redis.

## Expected Network Topology (Backend)
```
                    React
                      │
                REST + JSON
                      │
                      ▼
              API Gateway :8080
                      │
        ┌─────────────┼──────────────┐
        │             │              │
        ▼             ▼              ▼
      Auth          User          Candidate
      :8081         :8082           :8083

        ▼             ▼              ▼

       Job       Application      Interview
      :8084          :8085          :8086

        ▼                             ▼

 Notification                       Resume
     :8087                           :8088
```
