# Communication Patterns

SNAP_HIRE uses three primary communication mechanisms to handle different types of interactions.

## 1. REST (Synchronous)
Used for client-to-service communication and strictly necessary service-to-service synchronous calls.
```
Frontend
    ↓
API Gateway
    ↓
Services
```

## 2. RabbitMQ (Asynchronous)
Used for event-driven asynchronous processing to decouple services.
```
Domain Event
    ↓
RabbitMQ
    ↓
Asynchronous Consumer
```

## 3. WebSocket (Real-time)
Used for real-time push notifications and chat.
```
Notification Service
    ↓
WebSocket
    ↓
React
```
**Rule**: Do not use WebSocket for normal CRUD operations.

## Correlation ID Standard
All requests must include an `X-Correlation-ID` header.
- The API Gateway generates the Correlation ID if it is absent.
- Services propagate this ID to all downstream REST calls and RabbitMQ events.
- All log statements must include the Correlation ID for distributed tracing.

```
React
 ↓
Gateway (X-Correlation-ID generated)
 ↓
Spring Service
 ↓
RabbitMQ Event
 ↓
Node Service
```
