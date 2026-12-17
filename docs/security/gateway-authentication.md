# Gateway Authentication & Coarse Authorization

The API Gateway serves as the first line of defense in the SNAP_HIRE architecture. It enforces authentication globally (with exceptions for public endpoints) and applies coarse-grained Role-Based Access Control (RBAC).

## 1. Authentication Flow
- All incoming requests to protected endpoints must carry an `Authorization: Bearer <token>` header.
- The Gateway intercepts the request using Spring WebFlux Security.
- The JWT is parsed and validated using the symmetric secret (`JWT_SECRET`). 
- If validation fails (e.g., malformed, expired, fails to decrypt — tokens are encrypted JWEs, see `authentication.md`), the Gateway immediately aborts the request and returns a `401 Unauthorized` standard error response.
- If valid, the Gateway creates an authenticated `SecurityContext` containing the user's ID, email, and role.

## 2. Coarse-Grained Authorization
The Gateway applies HTTP-method-aware route authorization:
- **Public Routes (`permitAll()`)**:
  - `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`
  - `GET /api/v1/jobs/**`
- **Role-Restricted Routes**:
  - `POST/PUT/PATCH/DELETE /api/v1/jobs/**` requires `RECRUITER` or `ADMIN` role.
- **Protected Routes**:
  - All other routes require authentication.
- If a valid user attempts to access a route they lack permission for, the Gateway aborts the request and returns a `403 Forbidden` standard error response.

## 3. Downstream Identity Propagation
The Gateway strips any client-supplied `X-Authenticated-User-Id` and `X-Authenticated-Role` headers to prevent identity spoofing.
Upon successful authentication, the Gateway's `IdentityPropagationFilter` injects these headers directly into the proxied request. 
Downstream services can read these headers (or validate the forwarded JWT themselves) to establish identity for fine-grained resource authorization.

## 4. Distinction: Coarse vs. Fine-Grained Authorization
- **Gateway (Coarse)**: Verifies "Does this user have the required role to access this API group?"
- **Service (Fine)**: Verifies "Does this specific user have permission to modify this specific resource (e.g., does Candidate A own Application B)?"
The Gateway does NOT implement business logic or resource ownership checks.

## 5. Security & Error Handling
- JWT parsing exceptions are masked from the client.
- Security filters preserve the `X-Correlation-ID` header.
- CORS preflight `OPTIONS` requests bypass authentication.
- Standard JSON error contracts are returned via custom `ServerAuthenticationEntryPoint` and `ServerAccessDeniedHandler`.
