# API Conventions

All public APIs follow REST and JSON conventions over HTTP. They are documented using OpenAPI/Swagger.

## Base Path
All public APIs must be versioned. The Gateway preserves this path when routing to downstream services.
Standard format: `/api/v1/<resource>`

Examples:
- `/api/v1/auth`
- `/api/v1/users`
- `/api/v1/candidates`
- `/api/v1/jobs`
- `/api/v1/applications`
- `/api/v1/interviews`
- `/api/v1/notifications`
- `/api/v1/resumes`

## Standard HTTP Status Codes
- **200 OK**: Request succeeded.
- **201 CREATED**: Resource successfully created.
- **204 NO CONTENT**: Request succeeded, no response body (e.g., DELETE).
- **400 BAD REQUEST**: Invalid input, validation failure.
- **401 UNAUTHORIZED**: Missing or invalid authentication token.
- **403 FORBIDDEN**: Authenticated user lacks required permissions.
- **404 NOT FOUND**: Resource does not exist (or route not found by Gateway).
- **409 CONFLICT**: Resource state conflict (e.g., duplicate email).
- **422 UNPROCESSABLE ENTITY**: Semantic errors in input.
- **429 TOO MANY REQUESTS**: Rate limit exceeded.
- **500 INTERNAL SERVER ERROR**: Unexpected server error.
- **503 SERVICE UNAVAILABLE**: Downstream service unreachable from Gateway.

## Advanced Patterns
- **Pagination**: Use `page` and `size` query parameters.
- **Filtering**: Use explicit query parameters (e.g., `?status=PUBLISHED&type=FULL_TIME`).
- **Sorting**: Use `sort` query parameter (e.g., `?sort=createdAt,desc`).
