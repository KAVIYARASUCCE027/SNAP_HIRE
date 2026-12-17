package com.snaphirepro.application.outbox;

import com.snaphirepro.application.entity.Application;
import com.snaphirepro.application.entity.ApplicationStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.verify;

/**
 * The job title rides on the event so notification-service can name the job to the candidate, and a
 * submitted application also names the recruiter to tell about it and the applicant.
 */
@ExtendWith(MockitoExtension.class)
class OutboxEventFactoryTest {

    @Mock
    private OutboxEventRepository outboxEventRepository;

    private final JsonMapper mapper = JsonMapper.builder().build();

    private OutboxEventFactory factory;

    @BeforeEach
    void setUp() {
        factory = new OutboxEventFactory(outboxEventRepository, mapper);
    }

    private static Application application(ApplicationStatus status) {
        return Application.builder()
                .applicationId("app-1")
                .jobId("job-1")
                .candidateId("candidate-1")
                .resumeId("resume-1")
                .status(status)
                .build();
    }

    private JsonNode savedPayload() {
        ArgumentCaptor<OutboxEvent> saved = ArgumentCaptor.forClass(OutboxEvent.class);
        verify(outboxEventRepository).save(saved.capture());
        return mapper.readTree(saved.getValue().getPayload()).path("payload");
    }

    @Test
    void statusChangedEventCarriesTheJobTitle() {
        factory.saveApplicationStatusChangedEvent(application(ApplicationStatus.UNDER_REVIEW), "SUBMITTED",
                "Backend Developer (Java)", "correlation-1", "recruiter-1");

        JsonNode payload = savedPayload();
        assertEquals("Backend Developer (Java)", payload.path("jobTitle").asString());
        assertEquals("SUBMITTED", payload.path("previousStatus").asString());
        assertEquals("UNDER_REVIEW", payload.path("newStatus").asString());
        assertEquals("candidate-1", payload.path("candidateId").asString());
        assertEquals("recruiter-1", payload.path("changedBy").asString());
    }

    @Test
    void submittedEventCarriesTheJobTitle() {
        factory.saveApplicationSubmittedEvent(application(ApplicationStatus.SUBMITTED), "Graduate Software Engineer",
                null, null, "correlation-1", "candidate-1");

        JsonNode payload = savedPayload();
        assertEquals("Graduate Software Engineer", payload.path("jobTitle").asString());
        assertEquals("resume-1", payload.path("resumeId").asString());
        assertFalse(payload.has("recruiterId"));
        assertFalse(payload.has("candidateName"));
    }

    @Test
    void submittedEventNamesTheRecruiterToNotifyAndTheApplicant() {
        factory.saveApplicationSubmittedEvent(application(ApplicationStatus.SUBMITTED), "Graduate Software Engineer",
                "recruiter-1", "Ananya Sharma", "correlation-1", "candidate-1");

        JsonNode payload = savedPayload();
        assertEquals("recruiter-1", payload.path("recruiterId").asString());
        assertEquals("Ananya Sharma", payload.path("candidateName").asString());
        assertEquals("candidate-1", payload.path("candidateId").asString());
    }

    @Test
    void anUnknownJobTitleIsLeftOutOfThePayload() {
        factory.saveApplicationStatusChangedEvent(application(ApplicationStatus.SHORTLISTED), "UNDER_REVIEW",
                null, "correlation-1", "recruiter-1");

        JsonNode payload = savedPayload();
        assertFalse(payload.has("jobTitle"));
        assertEquals("SHORTLISTED", payload.path("newStatus").asString());
    }
}
