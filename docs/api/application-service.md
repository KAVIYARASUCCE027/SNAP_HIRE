# Application Service API Documentation

**Base URL:** `/api/v1/applications`
**Port:** `8085` (Internal) / `8080` (Gateway)
**Authentication:** Required for all operations.

## 1. Create Application
Creates a new application for a candidate to a specific job. The `candidateId` is strictly extracted from the JWT. Submitting a duplicate application for the same job will yield a `409 CONFLICT`. The job must be `PUBLISHED` and not expired.

**Request**
`POST /`
- **Headers:** `Authorization: Bearer <token>` (ROLE_CANDIDATE)
- **Body:**
```json
{
  "jobId": "uuid...",
  "resumeId": "RESUME-123",
  "coverLetter": "I am interested in this role...",
  "source": "DIRECT"
}
```

**Response (201 Created)**
Returns the created Application object in `SUBMITTED` state.

## 2. Get My Applications
Gets a paginated list of applications submitted by the authenticated candidate.

**Request**
`GET /me`
- **Headers:** `Authorization: Bearer <token>` (ROLE_CANDIDATE)
- **Query Parameters:** `page`, `size`, `sortBy`, `sortDir`

**Response (200 OK)**
```json
{
  "data": {
    "content": [ ... ],
    "page": 0,
    "size": 20,
    "totalElements": 5,
    "totalPages": 1
  }
}
```

## 3. Get Job Applications
Recruiters/Admins use this to retrieve all applications for a specific job they own. The service will fetch job ownership via internal APIs dynamically.

**Request**
`GET /job/{jobId}`
- **Headers:** `Authorization: Bearer <token>` (ROLE_RECRUITER, ROLE_ADMIN)
- **Query Parameters:** `status` (Optional filter), `page`, `size`, `sortBy`, `sortDir`

## 3b. Get My Applicants (all jobs)
Recruiters use this to retrieve applicants across every job they own — the applicant inbox.
Job ownership is resolved through job-service (`GET /api/v1/jobs/mine`), so only the caller's own postings are included.

**Request**
`GET /recruiter/me`
- **Headers:** `Authorization: Bearer <token>` (ROLE_RECRUITER)
- **Query Parameters:** `status` (Optional filter), `page`, `size`, `sortBy`, `sortDir`

Recruiter/admin responses are enriched with applicant identity (`candidateName`, `candidateEmail`,
`candidatePhone`, `candidateLocation`, `candidateProfileImageUrl`) resolved from user-service, plus
`jobTitle` and `companyName`. Enrichment is best-effort: a candidate with no account profile, or an
unavailable user-service, leaves those fields null rather than failing the request.

## 4. Get Application Details
Retrieves details of a specific application.
- Candidates can only view their own.
- Recruiters can only view applications for jobs they own.

**Request**
`GET /{applicationId}`
- **Headers:** `Authorization: Bearer <token>`

## 5. Candidate Withdraw
A candidate can withdraw an active application (`SUBMITTED`, `UNDER_REVIEW`, `SHORTLISTED`). 

**Request**
`POST /{applicationId}/withdraw`
- **Headers:** `Authorization: Bearer <token>` (ROLE_CANDIDATE)

## 6. Recruiter Review Lifecycle
These APIs move the application through the review pipeline. Requires the recruiter to own the job associated with the application.

- **Review:** `POST /{applicationId}/review` (`SUBMITTED` → `UNDER_REVIEW`)
- **Shortlist:** `POST /{applicationId}/shortlist` (`UNDER_REVIEW` → `SHORTLISTED`)
- **Reject:** `POST /{applicationId}/reject` (Transitions to `REJECTED`)
- **Hire:** `POST /{applicationId}/hire` (`SHORTLISTED` → `HIRED`)

## Error Codes
- `400 VALIDATION_ERROR`: Missing/invalid fields
- `401 UNAUTHORIZED`: Authentication missing
- `403 FORBIDDEN`: Action unauthorized
- `404 APPLICATION_NOT_FOUND`: Resource missing or IDOR blocked
- `409 DUPLICATE_APPLICATION`: Candidate already applied to this job
- `409 JOB_APPLICATION_CLOSED`: Job is not published or deadline passed
- `409 INVALID_APPLICATION_STATUS`: The lifecycle transition is invalid
- `503 JOB_SERVICE_UNAVAILABLE`: Job Service validation call failed
