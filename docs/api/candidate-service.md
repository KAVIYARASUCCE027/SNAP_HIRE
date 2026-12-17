# Candidate Service API Documentation

**Base URL:** `/api/v1/candidates`
**Port:** `8083` (Internal) / `8080` (Gateway)
**Authentication:** Required (Bearer JWT)

## 1. Get Current Candidate Profile
Retrieves the candidate hiring profile of the authenticated user.

**Request**
`GET /me`
- **Headers:** `Authorization: Bearer <token>`

**Response (200 OK)**
```json
{
  "data": {
    "candidateId": "64abcd...",
    "userId": "USER-1234",
    "headline": "Backend Engineer",
    "professionalSummary": "Experienced developer...",
    "skills": [
      {
        "name": "Java",
        "level": "INTERMEDIATE",
        "years": 3
      }
    ],
    "education": [...],
    "experience": [...],
    "projects": [...],
    "certifications": [...],
    "preferredLocations": ["Remote", "New York"],
    "yearsOfExperience": 3,
    "portfolioUrl": "https://portfolio.example.com",
    "githubUrl": "https://github.com/example",
    "linkedinUrl": "https://linkedin.com/in/example",
    "createdAt": "2026-08-25T10:00:00Z",
    "updatedAt": "2026-08-25T10:00:00Z"
  },
  "traceId": "uuid-1234..."
}
```

## 2. Create Candidate Profile
Creates a new candidate profile for the authenticated user.

**Request**
`POST /me`
- **Headers:** `Authorization: Bearer <token>`
- **Body:** (Matches the profile fields, omitting IDs/timestamps)

**Response (201 Created)**
Returns the created profile.
**409 Conflict:** If a profile already exists for this `userId`.

## 3. Update Candidate Profile
Updates the existing candidate profile.

**Request**
`PUT /me` (or `PATCH /me`)
- **Headers:** `Authorization: Bearer <token>`
- **Body:** Same as POST.

**Response (200 OK)**
Returns the updated profile.

## 4. Get Profile Completeness
Calculates a deterministic completeness score based on filled fields.

**Request**
`GET /me/completeness`
- **Headers:** `Authorization: Bearer <token>`

**Response (200 OK)**
```json
{
  "data": {
    "percentage": 75,
    "missingSections": [
      "Resume",
      "Projects"
    ]
  },
  "traceId": "uuid-1234..."
}
```
