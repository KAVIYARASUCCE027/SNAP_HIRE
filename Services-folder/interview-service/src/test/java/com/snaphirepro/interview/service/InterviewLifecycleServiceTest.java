package com.snaphirepro.interview.service;

import com.snaphirepro.interview.client.ApplicationServiceClient;
import com.snaphirepro.interview.client.dto.ApplicationValidationResponse;
import com.snaphirepro.interview.dto.RescheduleInterviewRequest;
import com.snaphirepro.interview.entity.Interview;
import com.snaphirepro.interview.entity.InterviewRoundType;
import com.snaphirepro.interview.entity.InterviewStatus;
import com.snaphirepro.interview.exception.ResourceNotFoundException;
import com.snaphirepro.interview.outbox.OutboxEventFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.*;

/** Reschedule/cancel events name the job, reusing the ownership lookup rather than adding a call. */
@ExtendWith(MockitoExtension.class)
class InterviewLifecycleServiceTest {

    private static final Instant START = Instant.parse("2026-11-18T05:30:00Z");

    @Mock
    private InterviewService interviewService;

    @Mock
    private ApplicationServiceClient applicationServiceClient;

    @Mock
    private InterviewMapper interviewMapper;

    @Mock
    private OutboxEventFactory outboxEventFactory;

    @InjectMocks
    private InterviewLifecycleService lifecycle;

    private Interview scheduledInterview() {
        Interview interview = Interview.builder()
                .interviewId("interview-1")
                .applicationId("app-1")
                .jobId("job-1")
                .candidateId("candidate-1")
                .roundType(InterviewRoundType.TECHNICAL)
                .status(InterviewStatus.SCHEDULED)
                .scheduledStart(START)
                .scheduledEnd(START.plusSeconds(3600))
                .timezone("Asia/Kolkata")
                .build();
        when(interviewService.getInterviewEntity("interview-1")).thenReturn(interview);
        return interview;
    }

    /** What application-service returns to the recruiter who owns the posting. */
    private void ownerSeesApplicationWithTitle(String jobTitle) {
        ApplicationValidationResponse application = new ApplicationValidationResponse();
        application.setApplicationId("app-1");
        application.setCandidateId("candidate-1");
        application.setStatus("SHORTLISTED");
        application.setJobTitle(jobTitle);
        when(applicationServiceClient.getApplication("app-1")).thenReturn(application);
    }

    private static RescheduleInterviewRequest oneDayLater() {
        RescheduleInterviewRequest request = new RescheduleInterviewRequest();
        request.setScheduledStart(START.plusSeconds(86400));
        request.setScheduledEnd(START.plusSeconds(86400 + 3600));
        request.setTimezone("Asia/Kolkata");
        return request;
    }

    @Test
    void rescheduleNamesTheJobFromTheOwnershipLookup() {
        Interview interview = scheduledInterview();
        ownerSeesApplicationWithTitle("Senior Frontend Engineer");

        lifecycle.rescheduleInterview("interview-1", oneDayLater(), "recruiter-1", false);

        assertEquals(InterviewStatus.RESCHEDULED, interview.getStatus());
        verify(outboxEventFactory).saveInterviewRescheduledEvent(eq(interview), eq(START),
                eq("Senior Frontend Engineer"), anyString(), eq("recruiter-1"));
        verify(applicationServiceClient, times(1)).getApplication("app-1");
    }

    @Test
    void cancelNamesTheJobFromTheOwnershipLookup() {
        Interview interview = scheduledInterview();
        ownerSeesApplicationWithTitle("Senior Frontend Engineer");

        lifecycle.cancelInterview("interview-1", "recruiter-1", false);

        assertEquals(InterviewStatus.CANCELLED, interview.getStatus());
        verify(outboxEventFactory).saveInterviewCancelledEvent(eq(interview), eq("Senior Frontend Engineer"),
                anyString(), eq("recruiter-1"));
        verify(applicationServiceClient, times(1)).getApplication("app-1");
    }

    @Test
    void anAdminIsNotCheckedSoTheTitleIsLeftOut() {
        Interview interview = scheduledInterview();

        lifecycle.cancelInterview("interview-1", "admin-1", true);

        verify(outboxEventFactory).saveInterviewCancelledEvent(eq(interview), isNull(), anyString(), eq("admin-1"));
        verifyNoInteractions(applicationServiceClient);
    }

    @Test
    void aRecruiterWhoDoesNotOwnTheJobIsStillRefused() {
        Interview interview = scheduledInterview();
        when(applicationServiceClient.getApplication("app-1"))
                .thenThrow(new ResourceNotFoundException("Application not found with id: app-1"));

        assertThrows(AccessDeniedException.class,
                () -> lifecycle.rescheduleInterview("interview-1", oneDayLater(), "recruiter-2", false));

        assertEquals(InterviewStatus.SCHEDULED, interview.getStatus());
        assertEquals(START, interview.getScheduledStart());
        verifyNoInteractions(outboxEventFactory);
    }

    @Test
    void markingANoShowStillChecksOwnership() {
        scheduledInterview();
        when(applicationServiceClient.getApplication("app-1"))
                .thenThrow(new ResourceNotFoundException("Application not found with id: app-1"));

        assertThrows(AccessDeniedException.class, () -> lifecycle.markNoShow("interview-1", "recruiter-2", false));
    }
}
