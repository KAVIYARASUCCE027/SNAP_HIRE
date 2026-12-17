# Resume Service Testing Strategy

## Unit Tests
- `ResumeServiceTest`: Verifies business logic (version incrementing, active status toggling, ownership enforcement, exception throwing).

## Security Tests
- Integration tests simulating a candidate attempting to access a different candidate's resume (`403 Forbidden`).
- JWT expiration or missing JWT tests (`401 Unauthorized`).

## End-to-End Tests
- See the primary `e2e` folder for multi-service tests.
- E2E tests for Resume Service ensure that file uploads flow into storage, trigger text extraction, and become available for AI processing.

## Validation Scenarios Covered
- Valid file extensions (PDF, DOC, DOCX).
- File size limitations (default 10MB).
- Correct HTTP statuses (201 Created, 200 OK, 404 Not Found, 403 Forbidden).
