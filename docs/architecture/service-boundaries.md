# Service Boundaries

Each microservice in SNAP_HIRE has a strictly defined domain boundary.

## Auth Service
**Owns**:
- Credentials and password hashing
- Authentication and Authorization
- JWT generation and validation
- Refresh tokens
- OAuth/OIDC logic
- User roles (RBAC)

## User Service
**Owns**:
- Basic user profile information
- User preferences
- Account metadata

## Candidate Service
**Owns**:
- Candidate profiles
- Skills
- Education
- Work experience
- Projects and certifications

## Job Service
**Owns**:
- Jobs and job requirements
- Job lifecycle (DRAFT → PUBLISHED → CLOSED)
- Job search and filtering

## Application Service
**Owns**:
- Applications and Application State Machine
- Application history and status tracking
- Recruiter screening workflows
- Application events

## Interview Service
**Owns**:
- Interviews and Schedules
- Participants
- Interview feedback

## Notification Service
**Owns**:
- Notifications (Email and WebSocket)
- Chat functionality
- Notification preferences
- Async workers for delivery

## Resume Service
**Owns**:
- Resume upload and file validation
- File processing and parsing (PDF/DOCX)
- Resume metadata
- AI integration for resume processing
