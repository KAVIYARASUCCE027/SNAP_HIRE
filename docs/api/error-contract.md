# Standard Error Contract

All SNAP_HIRE services must return a standardized error response body for any HTTP 4xx or 5xx error.

## Common Error Structure
```json
{
  "timestamp": "2026-08-24T12:00:00Z",
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Invalid request",
  "path": "/api/v1/jobs",
  "traceId": "uuid"
}
```

## Error Codes
- `VALIDATION_ERROR`: Input validation failed.
- `AUTHENTICATION_ERROR`: Missing/invalid JWT or credentials.
- `AUTHORIZATION_ERROR`: Insufficient RBAC permissions.
- `NOT_FOUND_ERROR`: Requested resource not found.
- `CONFLICT_ERROR`: State conflict (e.g., trying to transition an application from REJECTED to HIRED).
- `INTERNAL_ERROR`: Unhandled exception.

## Security Rule
Never expose:
- Stack traces
- Database credentials or connection details
- JWT secrets
- Internal exception details or library-specific messages
