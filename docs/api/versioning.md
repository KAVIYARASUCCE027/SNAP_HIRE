# API Versioning

Standard versioning format: `/api/v1/...`

## Rules
- The version identifier (e.g., `v1`) must be included in the URL path.
- Breaking API changes (e.g., removing a field, changing a data type) require a new API version (e.g., `/api/v2/...`).
- Additive changes (e.g., adding a new optional field or a new endpoint) do not require a new API version.

Do not use unversioned endpoints like `/api/auth` for public consumption. Use `/api/v1/auth`.
