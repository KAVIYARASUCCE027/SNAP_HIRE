# Authorization and RBAC

This document outlines the authorization strategy for SNAP_HIRE.

## Strategy
SNAP_HIRE uses Role-Based Access Control (RBAC). 
Authorization is enforced at two layers:
1. **API Gateway**: Performs basic checks (e.g., ensuring a user is authenticated for protected routes and extracting roles).
2. **Individual Services**: Enforces fine-grained domain-specific rules (e.g., checking if the candidate actually owns the profile they are trying to update).

## Core Roles
- `ADMIN`
- `RECRUITER`
- `CANDIDATE`
- `INTERVIEWER`

For a detailed matrix of permissions, see `docs/security/rbac-matrix.md`.

*Note: RBAC logic is not implemented in Phase 1.*
