package com.snaphirepro.interview.service;

import com.snaphirepro.interview.client.ApplicationServiceClient;
import com.snaphirepro.interview.client.dto.ApplicationValidationResponse;
import com.snaphirepro.interview.dto.InterviewResponse;
import com.snaphirepro.interview.dto.RescheduleInterviewRequest;
import com.snaphirepro.interview.entity.Interview;
import com.snaphirepro.interview.entity.InterviewStatus;
import com.snaphirepro.interview.entity.InterviewStatusHistory;
import com.snaphirepro.interview.entity.ParticipantRole;
import com.snaphirepro.interview.exception.InvalidInterviewStateException;
import com.snaphirepro.interview.outbox.OutboxEventFactory;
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
public class InterviewLifecycleService {

    private final InterviewService interviewService;
    private final ApplicationServiceClient applicationServiceClient;
    private final InterviewMapper interviewMapper;
    private final OutboxEventFactory outboxEventFactory;

    @Transactional
    public InterviewResponse rescheduleInterview(String interviewId, RescheduleInterviewRequest request, String recruiterId, boolean isAdmin) {
        Interview interview = interviewService.getInterviewEntity(interviewId);
        ApplicationValidationResponse application = verifyRecruiterCanManage(interview, isAdmin);
        
        if (List.of(InterviewStatus.COMPLETED, InterviewStatus.CANCELLED, InterviewStatus.NO_SHOW, InterviewStatus.IN_PROGRESS).contains(interview.getStatus())) {
            throw new InvalidInterviewStateException("Cannot reschedule an interview in status: " + interview.getStatus());
        }
        
        if (!request.getScheduledStart().isBefore(request.getScheduledEnd())) {
            throw new IllegalArgumentException("Scheduled start time must be before end time");
        }
        
        Instant previousStart = interview.getScheduledStart();
        
        interview.setScheduledStart(request.getScheduledStart());
        interview.setScheduledEnd(request.getScheduledEnd());
        interview.setTimezone(request.getTimezone());
        
        InterviewResponse response = transitionState(interview, InterviewStatus.RESCHEDULED, recruiterId);
        
        String correlationId = MDC.get("X-Correlation-ID") != null ? MDC.get("X-Correlation-ID") : UUID.randomUUID().toString();
        outboxEventFactory.saveInterviewRescheduledEvent(interview, previousStart, jobTitleOf(application), correlationId, recruiterId);
        
        return response;
    }
    
    @Transactional
    public InterviewResponse cancelInterview(String interviewId, String recruiterId, boolean isAdmin) {
        Interview interview = interviewService.getInterviewEntity(interviewId);
        ApplicationValidationResponse application = verifyRecruiterCanManage(interview, isAdmin);
        
        if (List.of(InterviewStatus.COMPLETED, InterviewStatus.CANCELLED, InterviewStatus.NO_SHOW).contains(interview.getStatus())) {
            throw new InvalidInterviewStateException("Cannot cancel an interview already in a terminal state");
        }
        
        InterviewResponse response = transitionState(interview, InterviewStatus.CANCELLED, recruiterId);
        
        String correlationId = MDC.get("X-Correlation-ID") != null ? MDC.get("X-Correlation-ID") : UUID.randomUUID().toString();
        outboxEventFactory.saveInterviewCancelledEvent(interview, jobTitleOf(application), correlationId, recruiterId);
        
        return response;
    }
    
    @Transactional
    public InterviewResponse markNoShow(String interviewId, String recruiterId, boolean isAdmin) {
        Interview interview = interviewService.getInterviewEntity(interviewId);
        verifyRecruiterCanManage(interview, isAdmin);
        
        if (List.of(InterviewStatus.COMPLETED, InterviewStatus.CANCELLED, InterviewStatus.NO_SHOW).contains(interview.getStatus())) {
            throw new InvalidInterviewStateException("Cannot mark no-show for an interview in a terminal state");
        }
        
        return transitionState(interview, InterviewStatus.NO_SHOW, recruiterId);
    }
    
    @Transactional
    public InterviewResponse startInterview(String interviewId, String userId, boolean isAdmin) {
        Interview interview = interviewService.getInterviewEntity(interviewId);
        
        if (!isAdmin) {
            boolean isAuthorized = interview.getParticipants().stream()
                .anyMatch(p -> p.getUserId().equals(userId) && (p.getRole() == ParticipantRole.INTERVIEWER || p.getRole() == ParticipantRole.RECRUITER));
            if (!isAuthorized) {
                // If not interviewer/recruiter participant, check if they are the recruiter who owns it
                try {
                    applicationServiceClient.getApplication(interview.getApplicationId());
                } catch (Exception e) {
                    throw new AccessDeniedException("You do not have permission to start this interview");
                }
            }
        }
        
        if (!List.of(InterviewStatus.SCHEDULED, InterviewStatus.RESCHEDULED).contains(interview.getStatus())) {
            throw new InvalidInterviewStateException("Only SCHEDULED or RESCHEDULED interviews can be started");
        }
        
        return transitionState(interview, InterviewStatus.IN_PROGRESS, userId);
    }
    
    @Transactional
    public InterviewResponse completeInterview(String interviewId, String userId, boolean isAdmin) {
        Interview interview = interviewService.getInterviewEntity(interviewId);
        
        if (!isAdmin) {
            boolean isAuthorized = interview.getParticipants().stream()
                .anyMatch(p -> p.getUserId().equals(userId) && (p.getRole() == ParticipantRole.INTERVIEWER || p.getRole() == ParticipantRole.RECRUITER));
            if (!isAuthorized) {
                try {
                    applicationServiceClient.getApplication(interview.getApplicationId());
                } catch (Exception e) {
                    throw new AccessDeniedException("You do not have permission to complete this interview");
                }
            }
        }
        
        if (interview.getStatus() != InterviewStatus.IN_PROGRESS) {
            throw new InvalidInterviewStateException("Only IN_PROGRESS interviews can be completed");
        }
        
        InterviewResponse response = transitionState(interview, InterviewStatus.COMPLETED, userId);
        
        String correlationId = MDC.get("X-Correlation-ID") != null ? MDC.get("X-Correlation-ID") : UUID.randomUUID().toString();
        outboxEventFactory.saveInterviewCompletedEvent(interview, correlationId, userId);
        
        return response;
    }
    
    /**
     * Throws unless the caller may manage this interview: application-service only returns the
     * application to the recruiter who owns its posting. Returns that application, which carries
     * the job title for the candidate's notification; null for an admin, who is not checked.
     */
    private ApplicationValidationResponse verifyRecruiterCanManage(Interview interview, boolean isAdmin) {
        if (isAdmin) {
            return null;
        }
        try {
            return applicationServiceClient.getApplication(interview.getApplicationId());
        } catch (Exception e) {
            throw new AccessDeniedException("You do not have permission to manage this interview");
        }
    }

    /** Null when unknown (an admin's action); the notification then just doesn't name the job. */
    private static String jobTitleOf(ApplicationValidationResponse application) {
        return application != null ? application.getJobTitle() : null;
    }
    
    private InterviewResponse transitionState(Interview interview, InterviewStatus newStatus, String changedBy) {
        InterviewStatus oldStatus = interview.getStatus();
        interview.setStatus(newStatus);
        interview.setUpdatedAt(Instant.now());
        
        if (newStatus == InterviewStatus.CANCELLED) {
            interview.setCancelledAt(Instant.now());
        } else if (newStatus == InterviewStatus.COMPLETED) {
            interview.setCompletedAt(Instant.now());
        }
        
        interview.getStatusHistory().add(InterviewStatusHistory.builder()
                .from(oldStatus)
                .to(newStatus)
                .changedBy(changedBy)
                .changedAt(Instant.now())
                .build());
                
        interviewService.saveInterview(interview);
        log.info("Interview {} transitioned {} -> {} by {}", interview.getInterviewId(), oldStatus, newStatus, changedBy);
        
        return interviewMapper.toResponse(interview, true);
    }
}
