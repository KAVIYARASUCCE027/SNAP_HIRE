package com.snaphirepro.application.service;

import com.snaphirepro.application.client.JobServiceClient;
import com.snaphirepro.application.client.UserServiceClient;
import com.snaphirepro.application.client.dto.JobValidationResponse;
import com.snaphirepro.application.dto.CreateApplicationRequest;
import com.snaphirepro.application.entity.Application;
import com.snaphirepro.application.outbox.OutboxEventFactory;
import com.snaphirepro.application.repository.ApplicationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ApplicationServiceTest {

    @Mock
    private ApplicationRepository applicationRepository;

    @Mock
    private JobServiceClient jobServiceClient;

    @Mock
    private UserServiceClient userServiceClient;

    @Mock
    private ApplicationMapper applicationMapper;

    @Mock
    private OutboxEventFactory outboxEventFactory;

    @InjectMocks
    private ApplicationService applicationService;

    @BeforeEach
    void aPublishedJob() {
        // As the applying candidate sees it: job-service leaves recruiterId out for them
        JobValidationResponse job = new JobValidationResponse();
        job.setJobId("job-1");
        job.setStatus("PUBLISHED");
        job.setTitle("Senior Frontend Engineer");
        when(applicationRepository.existsByJobIdAndCandidateId("job-1", "candidate-1")).thenReturn(false);
        when(jobServiceClient.getJob("job-1")).thenReturn(job);
        when(applicationRepository.save(any(Application.class))).thenAnswer(call -> call.getArgument(0));
    }

    private void apply() {
        CreateApplicationRequest request = new CreateApplicationRequest();
        request.setJobId("job-1");
        request.setResumeId("resume-1");
        applicationService.createApplication("candidate-1", request);
    }

    @Test
    void theSubmittedEventNamesTheRecruiterToNotifyTheApplicantAndTheJob() {
        when(jobServiceClient.findRecruiterId("job-1")).thenReturn("recruiter-1");
        when(userServiceClient.findCandidateName("candidate-1")).thenReturn("Ananya Sharma");

        apply();

        verify(outboxEventFactory).saveApplicationSubmittedEvent(any(Application.class),
                eq("Senior Frontend Engineer"), eq("recruiter-1"), eq("Ananya Sharma"), anyString(), eq("candidate-1"));
    }

    @Test
    void anUnresolvedRecruiterStillLetsTheApplicationThrough() {
        when(jobServiceClient.findRecruiterId("job-1")).thenReturn(null);

        apply();

        verify(applicationRepository).save(any(Application.class));
        verify(userServiceClient, never()).findCandidateName(anyString()); // nobody to name them to
        verify(outboxEventFactory).saveApplicationSubmittedEvent(any(Application.class),
                eq("Senior Frontend Engineer"), isNull(), isNull(), anyString(), eq("candidate-1"));
    }
}
