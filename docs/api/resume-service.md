# Resume Service API Documentation

## Base Path
`/api/v1/resumes`

## Authentication
All endpoints require a valid JWT Bearer token (except health/actuator).

---

## Endpoints

### Upload Resume
`POST /api/v1/resumes`

**Content-Type**: `multipart/form-data`

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| file | File | Yes | Resume file (PDF, DOC, DOCX) |
| title | String | No | Display title for the resume |

**Response**: `201 Created`
```json
{
  "resumeId": "uuid",
  "candidateId": "jwt-sub",
  "fileName": "uuid.pdf",
  "originalFileName": "john_resume.pdf",
  "fileType": "application/pdf",
  "fileSize": 45321,
  "version": 1,
  "active": true,
  "title": "My Resume",
  "parsingStatus": "COMPLETED",
  "createdAt": "2026-08-27T10:00:00",
  "updatedAt": "2026-08-27T10:00:00",
  "rawText": null
}
```

---

### List My Resumes
`GET /api/v1/resumes/me`

**Role**: Any authenticated user (candidate owns the data)

**Response**: `200 OK` — Array of `ResumeResponse` sorted by version descending.

---

### Get Resume Metadata
`GET /api/v1/resumes/{resumeId}`

**Role**: Owner, RECRUITER, or ADMIN

**Response**: `200 OK` — `ResumeResponse` including `rawText` (extracted text).

> [!NOTE]
> The AI Service uses this endpoint to fetch resume text. The response includes `rawText` mapped from `extractedText`.

---

### Download Resume File
`GET /api/v1/resumes/{resumeId}/download`

**Role**: Owner, RECRUITER, or ADMIN

**Response**: Binary file with appropriate `Content-Type` and `Content-Disposition` headers.

---

### Update Resume Metadata
`PUT /api/v1/resumes/{resumeId}`

**Role**: Owner or ADMIN

**Request Body**:
```json
{
  "title": "Updated Title"
}
```

**Response**: `200 OK`

---

### Delete Resume
`DELETE /api/v1/resumes/{resumeId}`

**Role**: Owner or ADMIN

**Response**: `204 No Content`

Deletes both the physical file and the MongoDB document.

---

### Activate Resume
`POST /api/v1/resumes/{resumeId}/activate`

**Role**: Owner only

**Response**: `200 OK`

Deactivates the currently active resume and activates the requested one.

---

### Get Active Resume for Candidate (Internal/AI)
`GET /api/v1/resumes/candidate/{candidateId}`

**Role**: Owner, RECRUITER, or ADMIN

**Response**: `200 OK` — `ResumeResponse` with `rawText` included.

Used by the AI Service to retrieve resume content for analysis.

---

## Error Responses

All errors follow the standard SNAP_HIRE error contract:

```json
{
  "timestamp": "2026-08-27T10:00:00Z",
  "status": 404,
  "code": "NOT_FOUND",
  "message": "Resume not found with ID: xyz",
  "path": "/api/v1/resumes/xyz",
  "traceId": "correlation-id"
}
```

| Status | Code | Scenario |
|--------|------|----------|
| 400 | UNSUPPORTED_MEDIA_TYPE | Invalid file type |
| 401 | UNAUTHORIZED | Missing/invalid JWT |
| 403 | FORBIDDEN | Ownership violation |
| 404 | NOT_FOUND | Resume not found |
| 413 | PAYLOAD_TOO_LARGE | File exceeds 10MB |
| 500 | INTERNAL_ERROR | Unexpected error |
