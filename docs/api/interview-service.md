# Interview Service API Documentation

**Base URL:** `/api/v1/interviews`
**Port:** `8086` (Internal) / `8080` (Gateway)
**Authentication:** Required for all operations.

## 1. Create Interview
Schedules a new interview round for an application. Application must be `SHORTLISTED`.

**Request**
`POST /`
- **Headers:** `Authorization: Bearer <token>` (ROLE_RECRUITER, ROLE_ADMIN)
- **Body:**
```json
{
  "applicationId": "uuid...",
  "roundNumber": 1,
  "roundType": "TECHNICAL",
  "title": "Technical Interview",
  "description": "System Design and Java Core",
  "scheduledStart": "2026-09-01T10:00:00Z",
  "scheduledEnd": "2026-09-01T11:00:00Z",
  "timezone": "Asia/Kolkata",
  "locationType": "ONLINE",
  "meetingUrl": "https://meet.google.com/abc-defg-hij",
  "participants": [
    {
      "userId": "cand-123",
      "role": "CANDIDATE"
    },
    {
      "userId": "int-456",
      "role": "INTERVIEWER"
    }
  ]
}
```

## 2. Update Interview
Updates scheduled details of an interview. Only authorized recruiters or admins.

**Request**
`PUT /{interviewId}`
- **Headers:** `Authorization: Bearer <token>` (ROLE_RECRUITER, ROLE_ADMIN)
- **Body:** Similar to Create request, fields are optional.

## 3. Interview Listings

- **Candidate Interviews:** `GET /me` (ROLE_CANDIDATE)
- **Job Interviews:** `GET /job/{jobId}` (ROLE_RECRUITER, ROLE_ADMIN)
- **Application Interviews:** `GET /application/{applicationId}`

*Query Parameters:* `page`, `size`, `sortBy`, `sortDir`. For Job endpoint, optionally `status` and `roundType`.

## 4. Get Interview Details
Retrieves details of a specific interview. Internal feedback is stripped for candidates.

**Request**
`GET /{interviewId}`

## 5. Lifecycle Operations
These endpoints advance the interview state.

- **Reschedule:** `POST /{interviewId}/reschedule` (Recruiter)
- **Cancel:** `POST /{interviewId}/cancel` (Recruiter)
- **Start:** `POST /{interviewId}/start` (Interviewer/Recruiter)
- **Complete:** `POST /{interviewId}/complete` (Interviewer/Recruiter)
- **No-Show:** `POST /{interviewId}/no-show` (Recruiter)

## 6. Feedback Operations
Used by assigned interviewers/recruiters to submit or update feedback for an interview.

- **Submit Feedback:** `POST /{interviewId}/feedback`
- **Update Feedback:** `PUT /{interviewId}/feedback/{feedbackId}`

**Body:**
```json
{
  "rating": 4,
  "strengths": "Good system design skills",
  "weaknesses": "Lacking deep DB knowledge",
  "comments": "Strong candidate overall",
  "recommendation": "HIRE"
}
```

## Error Codes
- `400 VALIDATION_ERROR`: Invalid inputs or rating outside 1-5
- `403 FORBIDDEN`: Attempted to access an interview/feedback without authorization
- `404 INTERVIEW_NOT_FOUND`: Resource missing or IDOR blocked
- `409 INTERVIEW_TIME_CONFLICT`: The assigned interviewer has overlapping interviews
- `409 ROUND_ALREADY_EXISTS`: An interview for this application and round number already exists
- `409 APPLICATION_NOT_ELIGIBLE`: Application is not SHORTLISTED
- `409 INVALID_INTERVIEW_STATUS`: Invalid transition (e.g. Completing a CANCELLED interview)
- `409 FEEDBACK_ALREADY_EXISTS`: Reviewer already submitted feedback
- `503 DOWNSTREAM_SERVICE_UNAVAILABLE`: Application service validation failed
