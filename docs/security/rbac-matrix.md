# RBAC Matrix

SNAP_HIRE implements Role-Based Access Control (RBAC).

## Roles
- `ADMIN`: Platform administrator
- `RECRUITER`: Company representative
- `CANDIDATE`: Job applicant
- `INTERVIEWER`: Designated interviewer

## Permission Matrix

### CANDIDATE
- View published jobs
- Apply to jobs
- Manage own profile
- Manage own resume
- View own applications
- View own interviews

### RECRUITER
- Manage owned jobs (create, update, publish, close)
- View applications for owned jobs
- Shortlist or reject candidates
- Schedule interviews

### INTERVIEWER
- View assigned interviews
- Submit interview feedback

### ADMIN
- Manage users
- Manage roles
- General platform administration

*Note: This matrix defines the architectural roles and permissions. RBAC logic will not be implemented in Phase 1.*
