# User Service API Documentation

**Base URL:** `/api/v1/users`
**Port:** `8082` (Internal) / `8080` (Gateway)
**Authentication:** Required (Bearer JWT)

## 1. Get Current User Profile
Retrieves the profile of the currently authenticated user based on the JWT `sub` claim.

**Request**
`GET /me`
- **Headers:** `Authorization: Bearer <token>`

**Response (200 OK)**
```json
{
  "data": {
    "id": "64abcd...",
    "authUserId": "USER-1234",
    "email": "user@example.com",
    "firstName": "John",
    "lastName": "Doe",
    "phone": "+1234567890",
    "profileImageUrl": "https://example.com/image.jpg",
    "location": "New York, USA",
    "bio": "Software Engineer",
    "createdAt": "2026-08-25T10:00:00Z",
    "updatedAt": "2026-08-25T10:00:00Z"
  },
  "traceId": "uuid-1234..."
}
```

## 2. Update Current User Profile
Updates the profile for the currently authenticated user.

**Request**
`PUT /me` (or `PATCH /me`)
- **Headers:** `Authorization: Bearer <token>`
- **Body:**
```json
{
  "email": "updated@example.com",
  "firstName": "John",
  "lastName": "Doe",
  "phone": "+1987654321",
  "profileImageUrl": "https://example.com/new-image.jpg",
  "location": "San Francisco, USA",
  "bio": "Senior Software Engineer"
}
```

**Response (200 OK)**
Returns the updated profile object in the standard `data` envelope.

## 3. Get User Summary (Recruiter/Admin)
Identity-only view of another user. Recruiters need this to put a name and contact details
against someone who applied to one of their jobs; application-service calls it when building
recruiter-facing applicant lists. Deliberately omits `bio` and audit metadata.

**Request**
`GET /{userId}/summary`
- **Headers:** `Authorization: Bearer <token>` (ROLE_RECRUITER, ROLE_ADMIN)

**Response (200 OK)**
```json
{
  "data": {
    "authUserId": "USER-1234",
    "firstName": "John",
    "lastName": "Doe",
    "email": "user@example.com",
    "phone": "+1234567890",
    "location": "New York, USA",
    "profileImageUrl": "https://example.com/image.jpg"
  },
  "traceId": "uuid-1234..."
}
```

## Error Responses
- **401 Unauthorized:** Missing or invalid JWT.
- **404 Not Found:** The user has not yet created a profile (handled dynamically on PUT).
- **400 Bad Request:** Validation failure on the request body (e.g., email format, length constraints).
