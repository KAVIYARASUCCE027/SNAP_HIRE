package com.snaphirepro.application.service;

import com.snaphirepro.application.client.JobServiceClient;
import com.snaphirepro.application.client.dto.JobValidationResponse;
import com.snaphirepro.application.dto.ApplicationResponse;
import com.snaphirepro.application.entity.Application;
import com.snaphirepro.application.entity.ApplicationStatus;
import com.snaphirepro.application.entity.ApplicationStatusHistory;
import com.snaphirepro.application.exception.InvalidApplicationStateException;
import com.snaphirepro.application.outbox.OutboxEventFactory;
import org.springframework.transaction.annotation.Transactional;
import org.slf4j.MDC;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class ApplicationLifecycleService {

    private final ApplicationService applicationService;
    private final JobServiceClient jobServiceClient;
    private final ApplicationMapper applicationMapper;
    private final OutboxEventFactory outboxEventFactory;

    @Transactional
    public ApplicationResponse withdrawApplication(String applicationId, String candidateId) {
        Application application = applicationService.getApplicationEntity(applicationId);
        
        if (!application.getCandidateId().equals(candidateId)) {
            throw new AccessDeniedException("You do not have permission to withdraw this application");
        }
        
        if (List.of(ApplicationStatus.WITHDRAWN, ApplicationStatus.REJECTED, ApplicationStatus.HIRED).contains(application.getStatus())) {
            throw new InvalidApplicationStateException("Cannot withdraw an application in status: " + application.getStatus());
        }
        
        return transitionState(application, ApplicationStatus.WITHDRAWN, candidateId, null);
    }
    
    @Transactional
    public ApplicationResponse reviewApplication(String applicationId, String recruiterId, boolean isAdmin) {
        Application application = applicationService.getApplicationEntity(applicationId);
        JobValidationResponse job = verifyRecruiterOwnsJob(application, recruiterId, isAdmin);
        
        if (application.getStatus() != ApplicationStatus.SUBMITTED) {
            throw new InvalidApplicationStateException("Only SUBMITTED applications can be placed UNDER_REVIEW");
        }
        
        return transitionState(application, ApplicationStatus.UNDER_REVIEW, recruiterId, job);
    }
    
    @Transactional
    public ApplicationResponse shortlistApplication(String applicationId, String recruiterId, boolean isAdmin) {
        Application application = applicationService.getApplicationEntity(applicationId);
        JobValidationResponse job = verifyRecruiterOwnsJob(application, recruiterId, isAdmin);
        
        if (application.getStatus() != ApplicationStatus.UNDER_REVIEW) {
            throw new InvalidApplicationStateException("Only UNDER_REVIEW applications can be SHORTLISTED");
        }
        
        return transitionState(application, ApplicationStatus.SHORTLISTED, recruiterId, job);
    }
    
    @Transactional
    public ApplicationResponse rejectApplication(String applicationId, String recruiterId, boolean isAdmin) {
        Application application = applicationService.getApplicationEntity(applicationId);
        JobValidationResponse job = verifyRecruiterOwnsJob(application, recruiterId, isAdmin);
        
        if (List.of(ApplicationStatus.WITHDRAWN, ApplicationStatus.REJECTED, ApplicationStatus.HIRED).contains(application.getStatus())) {
            throw new InvalidApplicationStateException("Cannot reject an application already in a terminal state");
        }
        
        return transitionState(application, ApplicationStatus.REJECTED, recruiterId, job);
    }
    
    @Transactional
    public ApplicationResponse hireApplication(String applicationId, String recruiterId, boolean isAdmin) {
        Application application = applicationService.getApplicationEntity(applicationId);
        JobValidationResponse job = verifyRecruiterOwnsJob(application, recruiterId, isAdmin);
        
        if (application.getStatus() != ApplicationStatus.SHORTLISTED) {
            throw new InvalidApplicationStateException("Only SHORTLISTED applications can be HIRED");
        }
        
        return transitionState(application, ApplicationStatus.HIRED, recruiterId, job);
    }
    
    /**
     * Throws unless the caller may manage this application. Returns the posting fetched for that
     * check, so the status-change event can carry its title without a second lookup; null for an
     * admin, whose access is not checked against the posting.
     */
    private JobValidationResponse verifyRecruiterOwnsJob(Application application, String recruiterId, boolean isAdmin) {
        if (isAdmin) {
            return null;
        }
        // job-service only returns recruiterId to the owner, so a null here means the
        // caller does not own the posting this application belongs to.
        JobValidationResponse job = jobServiceClient.getJob(application.getJobId());
        if (!recruiterId.equals(job.getRecruiterId())) {
            throw new AccessDeniedException("You do not have permission to manage this application");
        }
        return job;
    }

    /**
     * The posting's title for the candidate's notification. Best effort: a job-service hiccup must
     * not block a status change; without a title the notification just doesn't name the job.
     */
    private String findJobTitle(String jobId) {
        try {
            return jobServiceClient.getJob(jobId).getTitle();
        } catch (RuntimeException e) {
            log.warn("Could not look up the title of job {} for the status-change notification: {}", jobId, e.getMessage());
            return null;
        }
    }

    /** @param job the posting when the caller already fetched it (null otherwise) */
    private ApplicationResponse transitionState(Application application, ApplicationStatus newStatus, String changedBy,
                                                JobValidationResponse job) {
        ApplicationStatus oldStatus = application.getStatus();
        application.setStatus(newStatus);
        application.setUpdatedAt(Instant.now());
        
        if (newStatus == ApplicationStatus.WITHDRAWN) {
            application.setWithdrawnAt(Instant.now());
        } else if (newStatus == ApplicationStatus.REJECTED) {
            application.setRejectedAt(Instant.now());
        } else if (newStatus == ApplicationStatus.SHORTLISTED) {
            application.setShortlistedAt(Instant.now());
        }
        
        application.getStatusHistory().add(ApplicationStatusHistory.builder()
                .from(oldStatus)
                .to(newStatus)
                .changedBy(changedBy)
                .changedAt(Instant.now())
                .build());
                
        applicationService.saveApplication(application);
        
        String correlationId = MDC.get("X-Correlation-ID") != null ? MDC.get("X-Correlation-ID") : UUID.randomUUID().toString();
        
        if (newStatus == ApplicationStatus.WITHDRAWN) {
            outboxEventFactory.saveApplicationWithdrawnEvent(application, correlationId, changedBy);
        } else {
            // Withdrawals notify no one, so only status changes need the title.
            String jobTitle = job != null ? job.getTitle() : findJobTitle(application.getJobId());
            outboxEventFactory.saveApplicationStatusChangedEvent(application, oldStatus.name(), jobTitle, correlationId, changedBy);
        }
        
        log.info("Application {} transitioned {} -> {} by {}", application.getApplicationId(), oldStatus, newStatus, changedBy);
        
        // Return recruiter view to include history, except if it was withdrawn (candidate), they won't get history in response
        boolean isRecruiterOrAdmin = !application.getCandidateId().equals(changedBy);
        return applicationMapper.toResponse(application, isRecruiterOrAdmin);
    }
}
