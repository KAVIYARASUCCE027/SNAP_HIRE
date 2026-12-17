package com.snaphirepro.interview.outbox;

import com.snaphirepro.interview.entity.Interview;
import com.snaphirepro.interview.entity.InterviewRoundType;
import com.snaphirepro.interview.entity.InterviewStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.verify;

/** The job title rides on interview events so notification-service can name the job to the candidate. */
@ExtendWith(MockitoExtension.class)
class OutboxEventFactoryTest {

    private static final Instant START = Instant.parse("2026-11-18T05:30:00Z");

    @Mock
    private OutboxEventRepository outboxEventRepository;

    private final JsonMapper mapper = JsonMapper.builder().build();

    private OutboxEventFactory factory;

    @BeforeEach
    void setUp() {
        factory = new OutboxEventFactory(outboxEventRepository, mapper);
    }

    private static Interview interview() {
        return Interview.builder()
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
    }

    private JsonNode savedPayload() {
        ArgumentCaptor<OutboxEvent> saved = ArgumentCaptor.forClass(OutboxEvent.class);
        verify(outboxEventRepository).save(saved.capture());
        return mapper.readTree(saved.getValue().getPayload()).path("payload");
    }

    @Test
    void scheduledEventCarriesTheJobTitle() {
        factory.saveInterviewScheduledEvent(interview(), "Senior Frontend Engineer", "correlation-1", "recruiter-1");

        JsonNode payload = savedPayload();
        assertEquals("Senior Frontend Engineer", payload.path("jobTitle").asString());
        assertEquals("TECHNICAL", payload.path("roundType").asString());
        assertEquals("Asia/Kolkata", payload.path("timezone").asString());
    }

    @Test
    void rescheduledEventCarriesTheJobTitle() {
        factory.saveInterviewRescheduledEvent(interview(), START.minusSeconds(86400), "Senior Frontend Engineer",
                "correlation-1", "recruiter-1");

        JsonNode payload = savedPayload();
        assertEquals("Senior Frontend Engineer", payload.path("jobTitle").asString());
        assertEquals(START.toString(), payload.path("newStart").asString());
    }

    @Test
    void cancelledEventCarriesTheJobTitle() {
        factory.saveInterviewCancelledEvent(interview(), "Senior Frontend Engineer", "correlation-1", "recruiter-1");

        JsonNode payload = savedPayload();
        assertEquals("Senior Frontend Engineer", payload.path("jobTitle").asString());
        assertEquals("recruiter-1", payload.path("cancelledBy").asString());
    }

    @Test
    void anUnknownJobTitleIsLeftOutOfThePayload() {
        factory.saveInterviewCancelledEvent(interview(), null, "correlation-1", "admin-1");

        assertFalse(savedPayload().has("jobTitle"));
    }
}
