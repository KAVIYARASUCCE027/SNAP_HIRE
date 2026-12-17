package com.snaphirepro.application.service;

import com.snaphirepro.application.client.JobServiceClient;
import com.snaphirepro.application.client.dto.JobValidationResponse;
import com.snaphirepro.application.entity.Application;
import com.snaphirepro.application.entity.ApplicationStatus;
import com.snaphirepro.application.outbox.OutboxEventFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.*;

/** Status-change events name the job, without costing a second job-service call or blocking the change. */
@ExtendWith(MockitoExtension.class)
class ApplicationLifecycleServiceTest {

    @Mock
    private ApplicationService applicationService;

    @Mock
    private JobServiceClient jobServiceClient;

    @Mock
    private ApplicationMapper applicationMapper;

    @Mock
    private OutboxEventFactory outboxEventFactory;

    @InjectMocks
    private ApplicationLifecycleService lifecycle;

    private Application submittedApplication() {
        Application application = Application.builder()
                .applicationId("app-1")
                .jobId("job-1")
                .candidateId("candidate-1")
                .status(ApplicationStatus.SUBMITTED)
                .build();
        when(applicationService.getApplicationEntity("app-1")).thenReturn(application);
        return application;
    }

    private static JobValidationResponse job(String recruiterId, String title) {
        JobValidationResponse job = new JobValidationResponse();
        job.setJobId("job-1");
        job.setStatus("PUBLISHED");
        job.setRecruiterId(recruiterId); // job-service only returns it to the posting's owner
        job.setTitle(title);
        return job;
    }

    @Test
    void recruiterStatusChangeReusesTheOwnershipLookupForTheTitle() {
        Application application = submittedApplication();
        when(jobServiceClient.getJob("job-1")).thenReturn(job("recruiter-1", "Backend Developer (Java)"));

        lifecycle.reviewApplication("app-1", "recruiter-1", false);

        assertEquals(ApplicationStatus.UNDER_REVIEW, application.getStatus());
        verify(outboxEventFactory).saveApplicationStatusChangedEvent(eq(application), eq("SUBMITTED"),
                eq("Backend Developer (Java)"), anyString(), eq("recruiter-1"));
        verify(jobServiceClient, times(1)).getJob("job-1");
    }

    @Test
    void adminStatusChangeLooksTheTitleUp() {
        Application application = submittedApplication();
        when(jobServiceClient.getJob("job-1")).thenReturn(job(null, "Graduate Software Engineer"));

        lifecycle.reviewApplication("app-1", "admin-1", true);

        verify(outboxEventFactory).saveApplicationStatusChangedEvent(eq(application), eq("SUBMITTED"),
                eq("Graduate Software Engineer"), anyString(), eq("admin-1"));
    }

    @Test
    void aFailedTitleLookupDoesNotBlockTheStatusChange() {
        Application application = submittedApplication();
        when(jobServiceClient.getJob("job-1")).thenThrow(new RuntimeException("JOB_SERVICE_UNAVAILABLE"));

        lifecycle.reviewApplication("app-1", "admin-1", true);

        assertEquals(ApplicationStatus.UNDER_REVIEW, application.getStatus());
        verify(applicationService).saveApplication(application);
        verify(outboxEventFactory).saveApplicationStatusChangedEvent(eq(application), eq("SUBMITTED"),
                isNull(), anyString(), eq("admin-1"));
    }

    @Test
    void aRecruiterWhoDoesNotOwnTheJobIsStillRefused() {
        Application application = submittedApplication();
        when(jobServiceClient.getJob("job-1")).thenReturn(job(null, "Backend Developer (Java)"));

        assertThrows(AccessDeniedException.class, () -> lifecycle.reviewApplication("app-1", "recruiter-2", false));

        assertEquals(ApplicationStatus.SUBMITTED, application.getStatus());
        verifyNoInteractions(outboxEventFactory);
    }

    @Test
    void aWithdrawalNeedsNoTitleLookup() {
        Application application = submittedApplication();

        lifecycle.withdrawApplication("app-1", "candidate-1");

        assertEquals(ApplicationStatus.WITHDRAWN, application.getStatus());
        verify(outboxEventFactory).saveApplicationWithdrawnEvent(eq(application), anyString(), eq("candidate-1"));
        verifyNoInteractions(jobServiceClient);
    }
}
