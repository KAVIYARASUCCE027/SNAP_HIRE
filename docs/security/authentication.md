# Authentication & Security Architecture

SNAP_HIRE uses stateless JSON Web Tokens (JWT) for authentication, supplemented by an opaque refresh token mechanism for secure session extension.

## 1. Password Storage
Passwords are NEVER stored in plain text. They are hashed using **BCrypt** with an appropriate work factor (salt is automatically generated per password by BCrypt).
Passwords and password hashes are never returned in any API responses.

## 2. JWT Access Tokens
Access tokens are stateless and short-lived (default 15 minutes).
- **Encrypted**, not just signed: every token is a compact JWE (five dot-separated parts) with `"alg":"dir"` and `"enc":"A256GCM"`. Anyone holding a token (browser storage, logs, proxies) sees only ciphertext; the claims are readable only by services that hold the key.
- AES-256-GCM is authenticated encryption, so a token also cannot be forged or altered without the key. Tokens that are merely signed (the old HS512 format), made with another key, altered, or expired are rejected.
- The 256-bit AES key is the SHA-256 of the environment variable `JWT_SECRET` (at least 32 bytes; every service refuses to start otherwise). Every service derives it the same way: `JweKeys` in the Java services (jjwt), `config/jwt.ts` in the Node services (`jose`), and the security module in the Python services (`jwcrypto`).
- Contains minimal claims: `sub` (user id), `email`, `role`, `iat`, `exp`.
- Issued upon successful login, Google sign-in or token refresh.
- Service-to-service system tokens (`sub: system:<service>`, `role: ADMIN`, 60 seconds) use the same format and key.

## 3. Refresh Tokens
Refresh tokens are long-lived (default 7 days) and used to request new access tokens without requiring the user to log in again.
- They are **opaque random strings** (UUIDs) generated securely.
- **Storage**: The raw token is sent to the client. Only a SHA-256 hash of the token is stored in MongoDB (`refresh_tokens` collection). This prevents database compromise from leaking usable refresh tokens.
- **Delivery**: Sent to the client exclusively via `HttpOnly` cookies scoped to the `/api/v1/auth` path. This mitigates XSS attacks.
- **Rotation**: Every time a refresh token is used, it is revoked, and a new one is issued (Refresh Token Rotation).

## 4. Account Security
- **Account Status**: Accounts can be `ACTIVE` or `DISABLED`. Disabled accounts are blocked from logging in or refreshing tokens.
- **Roles**: Roles (`ADMIN`, `RECRUITER`, `CANDIDATE`, `INTERVIEWER`) determine system access. The public registration endpoint enforces `CANDIDATE` as the default role to prevent privilege escalation.

## 5. Future Enhancements
- **Rate Limiting**: Redis-backed rate limiting for login endpoints to prevent brute-force attacks.
- **OAuth/OIDC**: Integration with Google/GitHub identity providers.
- **Gateway Enforcement**: JWT validation at the Gateway layer for fully protected routes.
