# Phase 15: Frontend Feature Map

This document maps the planned frontend UI features to the exact backend endpoints available through the API Gateway, enforcing strict adherence to the existing microservice architecture.

## 1. Authentication & Onboarding

| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| Register | `/register` | `authService.register` | Auth | `POST /api/v1/auth/register` | NONE |
| Login | `/login` | `authService.login` | Auth | `POST /api/v1/auth/login` | NONE |
| Get Current User | (App Shell) | `authService.getMe` | Auth | `GET /api/v1/auth/me` | ANY |
| Refresh Token | (Interceptor) | `authService.refresh` | Auth | `POST /api/v1/auth/refresh` | NONE |
| Logout | (User Menu) | `authService.logout` | Auth | `POST /api/v1/auth/logout` | ANY |

## 2. Candidate Experience

### 2.1 Profile Management
| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| View Profile | `/candidate/profile` | `candidateService.getProfile` | Candidate | `GET /api/v1/candidates/me` | CANDIDATE |
| Create Profile | `/candidate/profile/edit` | `candidateService.createProfile` | Candidate | `POST /api/v1/candidates/me` | CANDIDATE |
| Update Profile | `/candidate/profile/edit` | `candidateService.updateProfile` | Candidate | `PUT /api/v1/candidates/me` | CANDIDATE |
| Get Completeness | `/candidate/dashboard` | `candidateService.getCompleteness` | Candidate | `GET /api/v1/candidates/me/completeness` | CANDIDATE |

### 2.2 Resume Management
| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| Upload Resume | `/candidate/resumes` | `resumeService.upload` | Resume | `POST /api/v1/resumes` | CANDIDATE |
| List Resumes | `/candidate/resumes` | `resumeService.getMyResumes` | Resume | `GET /api/v1/resumes/me` | CANDIDATE |
| Get Details/Text | `/candidate/resumes/:id` | `resumeService.getResume` | Resume | `GET /api/v1/resumes/{id}` | CANDIDATE |
| Download File | `/candidate/resumes/:id` | `resumeService.download` | Resume | `GET /api/v1/resumes/{id}/download` | CANDIDATE |
| Update Title | `/candidate/resumes/:id` | `resumeService.update` | Resume | `PUT /api/v1/resumes/{id}` | CANDIDATE |
| Delete Resume | `/candidate/resumes/:id` | `resumeService.delete` | Resume | `DELETE /api/v1/resumes/{id}` | CANDIDATE |
| Activate Resume | `/candidate/resumes` | `resumeService.activate` | Resume | `POST /api/v1/resumes/{id}/activate` | CANDIDATE |

### 2.3 Job Search & Applications
| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| Browse Jobs | `/jobs` | `jobService.search` | Job | `GET /api/v1/jobs` | ANY |
| Job Details | `/jobs/:jobId` | `jobService.getJob` | Job | `GET /api/v1/jobs/{jobId}` | ANY |
| Apply | `/jobs/:jobId/apply` | `applicationService.apply` | Application | `POST /api/v1/applications` | CANDIDATE |
| My Applications | `/candidate/applications` | `applicationService.getMyApps` | Application | `GET /api/v1/applications/me` | CANDIDATE |
| Application Details | `/candidate/applications/:id` | `applicationService.getApp` | Application | `GET /api/v1/applications/{id}` | CANDIDATE |
| Withdraw App | `/candidate/applications/:id` | `applicationService.withdraw` | Application | `POST /api/v1/applications/{id}/withdraw` | CANDIDATE |

### 2.4 Candidate Interviews
| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| My Interviews | `/candidate/interviews` | `interviewService.getMyInterviews` | Interview | `GET /api/v1/interviews/me` | CANDIDATE |
| Interview Details | `/candidate/interviews/:id` | `interviewService.getInterview` | Interview | `GET /api/v1/interviews/{id}` | CANDIDATE |

### 2.5 Candidate AI Insights
| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| Analyze Resume | `/candidate/ai` | `aiService.analyzeResume` | AI | `POST /api/v1/ai/resume/analyze` | CANDIDATE |
| Job Match Score | `/jobs/:jobId` | `aiService.matchJob` | AI | `POST /api/v1/ai/candidates/me/job-match/{jobId}`| CANDIDATE |
| Career Insights | `/candidate/dashboard` | `aiService.getInsights` | AI | `POST /api/v1/ai/candidates/me/insights` | CANDIDATE |
| Check Job Status| (Background polling)| `aiService.getJobStatus` | AI | `GET /api/v1/ai/jobs/{jobId}` | ANY |

## 3. Recruiter Experience

### 3.1 Job Management
| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| Create Job | `/recruiter/jobs/new` | `jobService.create` | Job | `POST /api/v1/jobs` | RECRUITER |
| Update Job | `/recruiter/jobs/:id/edit`| `jobService.update` | Job | `PUT /api/v1/jobs/{jobId}` | RECRUITER |
| My Jobs | `/recruiter/dashboard` | `jobService.getMyJobs` | Job | `GET /api/v1/jobs/mine` | RECRUITER |
| Publish Job | `/recruiter/jobs/:id` | `jobService.publish` | Job | `POST /api/v1/jobs/{id}/publish` | RECRUITER |
| Pause Job | `/recruiter/jobs/:id` | `jobService.pause` | Job | `POST /api/v1/jobs/{id}/pause` | RECRUITER |
| Close Job | `/recruiter/jobs/:id` | `jobService.close` | Job | `POST /api/v1/jobs/{id}/close` | RECRUITER |

### 3.2 Applicant Tracking (ATS)
| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| View Applicants | `/recruiter/jobs/:jobId/applications`| `applicationService.getByJob` | Application | `GET /api/v1/applications/job/{jobId}` | RECRUITER |
| Review App | `/recruiter/applications/:id`| `applicationService.review` | Application | `POST /api/v1/applications/{id}/review` | RECRUITER |
| Shortlist App | `/recruiter/applications/:id`| `applicationService.shortlist`| Application | `POST /api/v1/applications/{id}/shortlist`| RECRUITER |
| Reject App | `/recruiter/applications/:id`| `applicationService.reject` | Application | `POST /api/v1/applications/{id}/reject` | RECRUITER |
| Hire App | `/recruiter/applications/:id`| `applicationService.hire` | Application | `POST /api/v1/applications/{id}/hire` | RECRUITER |

### 3.3 Interview Management
| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| Schedule | `/recruiter/applications/:id`| `interviewService.schedule` | Interview | `POST /api/v1/interviews` | RECRUITER |
| Edit Interview | `/recruiter/interviews/:id` | `interviewService.update` | Interview | `PUT /api/v1/interviews/{id}` | RECRUITER |
| Reschedule | `/recruiter/interviews/:id` | `interviewService.reschedule` | Interview | `POST /api/v1/interviews/{id}/reschedule`| RECRUITER |
| Cancel | `/recruiter/interviews/:id` | `interviewService.cancel` | Interview | `POST /api/v1/interviews/{id}/cancel` | RECRUITER |
| Mark No-Show | `/recruiter/interviews/:id` | `interviewService.noShow` | Interview | `POST /api/v1/interviews/{id}/no-show` | RECRUITER |

## 4. Interviewer Experience
| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| Start Interview | `/interviews/:id` | `interviewService.start` | Interview | `POST /api/v1/interviews/{id}/start` | INTERVIEWER |
| Complete | `/interviews/:id` | `interviewService.complete` | Interview | `POST /api/v1/interviews/{id}/complete` | INTERVIEWER |
| Submit Feedback | `/interviews/:id/feedback` | `interviewService.submitFeedback`| Interview | `POST /api/v1/interviews/{id}/feedback` | INTERVIEWER |

## 5. Global Real-time Notifications
| Feature | UI Screen | Frontend API Method | Backend Service | Actual Endpoint | Required Role |
|---------|-----------|---------------------|-----------------|-----------------|---------------|
| Socket Connection| `NotificationProvider` | `socket.io-client` | Notification | `ws://localhost:8080/ws/notifications/socket.io`| ANY |
| Get History | `NotificationBell` | `notificationService.getAll` | Notification | `GET /api/v1/notifications` | ANY |
| Unread Count | `NotificationBell` | `notificationService.getCount`| Notification | `GET /api/v1/notifications/unread-count`| ANY |
| Mark Read | `NotificationBell` | `notificationService.markRead`| Notification | `PATCH /api/v1/notifications/{id}/read` | ANY |
| Mark All Read | `NotificationBell` | `notificationService.markAllRead`|Notification| `PATCH /api/v1/notifications/read-all` | ANY |
