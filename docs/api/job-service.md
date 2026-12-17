# Job Service API Documentation

**Base URL:** `/api/v1/jobs`
**Port:** `8084` (Internal) / `8080` (Gateway)
**Authentication:** Required for management operations; Optional for public job discovery.

## 1. Create a Job Draft
Creates a new draft job posting. The `recruiterId` is automatically extracted from the JWT.

**Request**
`POST /`
- **Headers:** `Authorization: Bearer <token>`
- **Body:**
```json
{
  "title": "Backend Developer",
  "description": "Build scalable backend systems...",
  "companyName": "Snap Hire",
  "employmentType": "FULL_TIME",
  "workMode": "HYBRID",
  "location": "Bangalore, India",
  "experienceMin": 0,
  "experienceMax": 3,
  "salaryMin": 500000,
  "salaryMax": 900000,
  "currency": "INR",
  "skills": ["Java", "Spring Boot", "MongoDB"],
  "responsibilities": ["Build REST APIs", "Maintain backend services"],
  "qualifications": ["Bachelor's degree", "Programming knowledge"],
  "applicationDeadline": "2026-12-31T23:59:59Z"
}
```

**Response (201 Created)**
Returns the created job in DRAFT state.

## 2. Update a Job
Updates an existing job. Only the owning recruiter or an ADMIN can perform this action.

**Request**
`PUT /{jobId}`
- **Headers:** `Authorization: Bearer <token>`
- **Body:** Same as POST payload.

## 3. Public Job Search
Discovers PUBLISHED jobs. Does not require authentication for basic access. Excludes expired jobs.

**Request**
`GET /`
- **Query Parameters:**
  - `keyword`: (string) searches title and companyName.
  - `location`: (string) exact or case-insensitive match for location.
  - `skills`: (List<string>) jobs matching any of the skills.
  - `workMode`: (ONSITE, REMOTE, HYBRID)
  - `employmentType`: (FULL_TIME, PART_TIME, CONTRACT, INTERNSHIP, TEMPORARY)
  - `experienceMin`: (integer) filter jobs where max experience >= experienceMin
  - `experienceMax`: (integer) filter jobs where min experience <= experienceMax
  - `page`: (default 0)
  - `size`: (default 20, max 100)
  - `sortBy`: (createdAt, publishedAt, applicationDeadline, title)
  - `sortDir`: (ASC, DESC)

**Response (200 OK)**
```json
{
  "data": {
    "content": [
      {
        "jobId": "uuid...",
        "title": "Backend Developer",
        "companyName": "Snap Hire",
        ...
      }
    ],
    "page": 0,
    "size": 20,
    "totalElements": 1,
    "totalPages": 1
  }
}
```

## 4. Get My Jobs
Returns jobs created by the authenticated recruiter.

**Request**
`GET /mine`
- **Headers:** `Authorization: Bearer <token>`
- **Query Parameters:** `status`, `page`, `size`, `sortBy`, `sortDir`

## 5. Job Lifecycle Transitions
Use these endpoints to change job state. They enforce valid transition rules.

- **Publish:** `POST /{jobId}/publish` (Transitions from DRAFT or PAUSED to PUBLISHED. Validates deadline.)
- **Pause:** `POST /{jobId}/pause` (Transitions from PUBLISHED to PAUSED.)
- **Close:** `POST /{jobId}/close` (Transitions from PUBLISHED or PAUSED to CLOSED.)
- **Archive:** `POST /{jobId}/archive` (Transitions from CLOSED to ARCHIVED.)

## 6. Get Job Details
Gets details for a specific job.

**Request**
`GET /{jobId}`
- If the job is `PUBLISHED`, it is accessible to anyone.
- If the job is in any other state, it requires the caller to be the owning recruiter or an ADMIN.

**Response (200 OK)**
Returns the full job object.
