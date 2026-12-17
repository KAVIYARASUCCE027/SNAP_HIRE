# AI Service API

The AI Service (Port 8089) provides orchestration for asynchronous AI tasks such as Resume Analysis and Job Matching.

## Endpoints

### `POST /api/v1/ai/resume/analyze`
Starts an asynchronous job to analyze a candidate's resume.
- **Roles:** CANDIDATE, RECRUITER, ADMIN
- **Body:** `{ "resumeId": "string" }`
- **Response:** `{ "aiJobId": "string", "status": "PENDING" }`

### `POST /api/v1/ai/resume/extract-skills`
Starts an asynchronous job to extract skills from a resume.
- **Roles:** CANDIDATE, RECRUITER, ADMIN
- **Body:** `{ "resumeId": "string" }`
- **Response:** `{ "aiJobId": "string", "status": "PENDING" }`

### `POST /api/v1/ai/jobs/:jobId/match`
Starts an asynchronous job to match a specific candidate against a job.
- **Roles:** RECRUITER, ADMIN
- **Body:** `{ "candidateId": "string" }`
- **Response:** `{ "aiJobId": "string", "status": "PENDING" }`

### `POST /api/v1/ai/candidates/me/job-match/:jobId`
Starts an asynchronous job for a candidate to match their own profile against a job.
- **Roles:** CANDIDATE
- **Response:** `{ "aiJobId": "string", "status": "PENDING" }`

### `POST /api/v1/ai/candidates/me/insights`
Starts an asynchronous job to generate candidate career insights.
- **Roles:** CANDIDATE
- **Body:** `{ "targetRoles": ["string"] }`
- **Response:** `{ "aiJobId": "string", "status": "PENDING" }`

### `GET /api/v1/ai/jobs/:aiJobId`
Poll the status of an AI Job.
- **Roles:** Any authenticated user
- **Response:** 
```json
{
  "aiJobId": "string",
  "type": "string",
  "status": "COMPLETED",
  "result": { ... },
  "createdAt": "date",
  "completedAt": "date"
}
```

## Security
- Requires standard JWT Authentication.
- Enforces Role-Based Access Control (RBAC).
- `ai-service` enforces limits and deduplication via request hashing.
