package com.snaphirepro.interview.service;

import com.snaphirepro.interview.client.ApplicationServiceClient;
import com.snaphirepro.interview.client.dto.ApplicationValidationResponse;
import com.snaphirepro.interview.dto.CreateInterviewRequest;
import com.snaphirepro.interview.entity.Interview;
import com.snaphirepro.interview.entity.InterviewLocationType;
import com.snaphirepro.interview.entity.InterviewRoundType;
import com.snaphirepro.interview.entity.ParticipantRole;
import com.snaphirepro.interview.outbox.OutboxEventFactory;
import com.snaphirepro.interview.repository.InterviewRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class InterviewServiceTest {

    @Mock
    private InterviewRepository interviewRepository;

    @Mock
    private ApplicationServiceClient applicationServiceClient;

    @Mock
    private InterviewMapper interviewMapper;

    @Mock
    private OutboxEventFactory outboxEventFactory;

    @InjectMocks
    private InterviewService interviewService;

    private static CreateInterviewRequest.ParticipantDto participant(String userId, ParticipantRole role) {
        CreateInterviewRequest.ParticipantDto dto = new CreateInterviewRequest.ParticipantDto();
        dto.setUserId(userId);
        dto.setRole(role);
        return dto;
    }

    @Test
    void theScheduledEventNamesTheJob() {
        ApplicationValidationResponse application = new ApplicationValidationResponse();
        application.setApplicationId("app-1");
        application.setJobId("job-1");
        application.setCandidateId("candidate-1");
        application.setStatus("SHORTLISTED");
        application.setJobTitle("Senior Frontend Engineer");
        when(applicationServiceClient.getApplication("app-1")).thenReturn(application);
        when(interviewRepository.save(any(Interview.class))).thenAnswer(call -> call.getArgument(0));

        CreateInterviewRequest request = new CreateInterviewRequest();
        request.setApplicationId("app-1");
        request.setRoundNumber(1);
        request.setRoundType(InterviewRoundType.TECHNICAL);
        request.setTitle("Technical Round");
        request.setScheduledStart(Instant.parse("2026-11-18T05:30:00Z"));
        request.setScheduledEnd(Instant.parse("2026-11-18T06:30:00Z"));
        request.setTimezone("Asia/Kolkata");
        request.setLocationType(InterviewLocationType.ONLINE);
        request.setParticipants(List.of(
                participant("candidate-1", ParticipantRole.CANDIDATE),
                participant("recruiter-1", ParticipantRole.INTERVIEWER)));

        interviewService.createInterview(request, "recruiter-1");

        verify(outboxEventFactory).saveInterviewScheduledEvent(any(Interview.class), eq("Senior Frontend Engineer"),
                anyString(), eq("recruiter-1"));
    }
}
