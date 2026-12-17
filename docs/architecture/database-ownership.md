# Database Ownership

SNAP_HIRE uses a strict **database-per-service** architecture.
The primary database is **MongoDB Atlas**. There is no local MongoDB Docker container.

## Logical Databases
All databases may reside within the same MongoDB Atlas cluster, but they are logically separated.
- `snaphire_auth`
- `snaphire_users`
- `snaphire_candidates`
- `snaphire_jobs`
- `snaphire_applications`
- `snaphire_interviews`
- `snaphire_notifications`
- `snaphire_resumes`

## Ownership Mapping

| Service | Database |
|---------|----------|
| Auth Service | `snaphire_auth` |
| User Service | `snaphire_users` |
| Candidate Service | `snaphire_candidates` |
| Job Service | `snaphire_jobs` |
| Application Service | `snaphire_applications` |
| Interview Service | `snaphire_interviews` |
| Notification Service | `snaphire_notifications` |
| Resume Service | `snaphire_resumes` |

## Critical Rule
> **A service must never directly query another service's database.**

Communication across domain boundaries is handled exclusively through synchronous API calls (REST) or asynchronous domain events (RabbitMQ).
