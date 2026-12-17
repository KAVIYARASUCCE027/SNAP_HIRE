# Authentication Architecture

SNAP_HIRE uses a JWT-based authentication system with support for future OIDC integration.

## Initial Authentication Flow
1. User provides Email/Password.
2. **Auth Service** validates credentials.
3. System issues an Access Token and a Refresh Token.

## Tokens

### Access Token
- Format: JWT
- Scope: Contains roles and basic user identity (e.g., sub, email).
- Storage: Application memory (Frontend React state).
- Lifetime: Short-lived (e.g., 15 minutes).

### Refresh Token
- Format: Opaque token or JWT.
- Storage: `HttpOnly`, `Secure`, `SameSite` Cookie.
- Lifetime: Long-lived (e.g., 7 days).
- Purpose: Exchanged at the Auth Service for a new Access Token.

## Future OIDC Integration
Later phases will introduce OAuth 2.0 / OIDC support via:
- Google
- GitHub
- LinkedIn

These integrations will strictly use the **OAuth 2.0 Authorization Code Flow + PKCE** to ensure browser safety. The implicit flow is prohibited.

*Note: Authentication functionality will not be implemented in Phase 1.*
