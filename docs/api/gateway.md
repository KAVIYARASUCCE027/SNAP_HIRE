# API Gateway

The API Gateway is the single public HTTP entry point for the SNAP_HIRE backend, running on port `8080`.

## Responsibilities (Phase 3)
- Request Routing
- API Versioning enforcement
- CORS Configuration
- Correlation ID Injection/Propagation
- Structured Request/Response Logging
- Standardized Error Handling
- Downstream Timeout Management
- Health Checks

*Note: JWT Authentication, OAuth/OIDC, RBAC enforcement, and Rate Limiting are deferred to later phases.*

## Route Table

| Public Route               | Target Service | Authentication                   |
| -------------------------- | -------------- | -------------------------------- |
| `/api/v1/auth/**`          | Auth           | Public initially                 |
| `/api/v1/users/**`         | User           | Future protected                 |
| `/api/v1/candidates/**`    | Candidate      | Future protected                 |
| `/api/v1/jobs/**`          | Job            | GET public / mutations protected |
| `/api/v1/applications/**`  | Application    | Future protected                 |
| `/api/v1/interviews/**`    | Interview      | Future protected                 |
| `/api/v1/notifications/**` | Notification   | Future protected                 |
| `/api/v1/resumes/**`       | Resume         | Future protected                 |

*Path convention: The `/api/v1/...` prefix is preserved when forwarding requests to downstream services.*

## Cross-Origin Resource Sharing (CORS)
CORS is configured globally at the Gateway.
- **Allowed Origins**: Configurable via `CORS_ALLOWED_ORIGINS` (default: `http://localhost:5173`)
- **Allowed Methods**: GET, POST, PUT, PATCH, DELETE, OPTIONS
- **Allowed Headers**: Authorization, Content-Type, Accept, X-Correlation-ID
- **Allow Credentials**: `true`

## Correlation ID (`X-Correlation-ID`)
The Gateway ensures every request has a Correlation ID.
- If missing from the incoming request, a UUID is generated.
- The ID is forwarded to downstream services as an HTTP header.
- The ID is included in the Gateway's response headers.
- The ID is used in all structured logs.

## Error Handling
The Gateway provides standardized JSON error responses, conforming to the `docs/api/error-contract.md`. 
Common Gateway-generated errors:
- `404 ROUTE_NOT_FOUND`: When no matching route is found.
- `503 DOWNSTREAM_ERROR`: When a downstream service is unreachable or a connection is refused.
- `504 DOWNSTREAM_ERROR`: When a downstream service times out.

## Timeouts
Configurable via environment properties:
- `GATEWAY_CONNECT_TIMEOUT` (default: 5000ms)
- `GATEWAY_RESPONSE_TIMEOUT` (default: 10s)

## Health Endpoint
Available at: `http://localhost:8080/actuator/health`
