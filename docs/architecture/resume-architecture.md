# Resume Service Architecture

## Responsibilities
The Resume Service manages the entire lifecycle of candidate resumes:
- Storage of physical resume files
- Metadata tracking
- Resume versioning
- Active resume management
- Text extraction for AI ingestion

## Stack
- **Framework**: Spring Boot 3.3.x (Java 21)
- **Database**: MongoDB (`snaphire_resumes`)
- **Storage**: Local Storage (ready for S3 integration)
- **Parsing Engine**: Apache Tika
- **Security**: Lightweight JWT validation

## Domain Model
- `Resume`: Central entity tying a physical file in storage to a Candidate, with version and parsing metadata.
- **Parsing Status**: `PROCESSING`, `COMPLETED`, `FAILED`
- **Ownership**: Strict enforcement; Candidates can only view their own resumes; Recruiters/Admins can view active resumes for authorized candidates.

## Components
- **ResumeStorageProvider**: Abstract interface for reading/writing files.
- **LocalFileStorageProvider**: Current implementation storing files in `RESUME_STORAGE_PATH`.
- **ResumeParser**: Uses Tika to extract `rawText` synchronously during upload.

## Database Constraints
- The service DOES NOT connect to the Candidate or Application databases. All identities are trusted purely from the authenticated JWT token `sub` claim.
