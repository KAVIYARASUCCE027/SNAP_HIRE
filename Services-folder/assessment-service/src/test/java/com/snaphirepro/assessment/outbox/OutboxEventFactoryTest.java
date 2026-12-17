package com.snaphirepro.assessment.outbox;

import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssignmentStatus;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.verify;

/**
 * AssessmentAssignmentServiceTest already proves the service CALLS this factory; this proves the
 * factory writes a row whose JSON payload is actually what OutboxPublisher will send to RabbitMQ
 * and what notification-service's processAssessmentEvent expects to deserialize — the gap a
 * "was the method called" mock assertion alone can't close.
 */
@ExtendWith(MockitoExtension.class)
class OutboxEventFactoryTest {

    @Mock
    private OutboxEventRepository outboxEventRepository;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private OutboxEventFactory factory;

    @Test
    void savedEventPayloadMatchesWhatTheConsumerExpects() {
        factory = new OutboxEventFactory(outboxEventRepository, objectMapper);

        AssessmentAssignment assignment = AssessmentAssignment.builder()
                .assignmentId("assignment-1")
                .templateId("template-1")
                .jobId("job-1")
                .candidateId("candidate-1")
                .candidateName("Asha Rao")
                .candidateEmail("asha@example.com")
                .assignedByRecruiterId("recruiter-1")
                .status(AssignmentStatus.AVAILABLE)
                .scheduledStart(Instant.parse("2026-10-01T09:00:00Z"))
                .expiryTime(Instant.parse("2026-10-03T18:00:00Z"))
                .build();

        factory.saveAssessmentAssignedEvent(assignment, "Backend Screening", "Backend Engineer", "corr-1", "recruiter-1");

        ArgumentCaptor<OutboxEvent> captor = ArgumentCaptor.forClass(OutboxEvent.class);
        verify(outboxEventRepository).save(captor.capture());
        OutboxEvent saved = captor.getValue();

        assertEquals("AssessmentAssigned", saved.getEventType());
        assertEquals("assessment_assignment", saved.getAggregateType());
        assertEquals("assignment-1", saved.getAggregateId());
        assertEquals("corr-1", saved.getCorrelationId());
        assertEquals(OutboxStatus.PENDING, saved.getStatus());
        assertEquals(0, saved.getRetryCount());
        assertNotNull(saved.getEventId());

        // The envelope shape is shared platform-wide (see AssessmentEventEnvelope's Javadoc) —
        // notification-service's EventEnvelope reads exactly these top-level fields.
        JsonNode envelope = objectMapper.readTree(saved.getPayload());
        assertEquals("AssessmentAssigned", envelope.path("eventType").asString());
        assertEquals("assessment-service", envelope.path("producer").asString());
        assertEquals("recruiter-1", envelope.path("actorId").asString());
        assertEquals(saved.getEventId(), envelope.path("eventId").asString());

        JsonNode payload = envelope.path("payload");
        assertEquals("assignment-1", payload.path("assignmentId").asString());
        assertEquals("template-1", payload.path("templateId").asString());
        assertEquals("Backend Screening", payload.path("templateTitle").asString());
        assertEquals("job-1", payload.path("jobId").asString());
        assertEquals("Backend Engineer", payload.path("jobTitle").asString());
        assertEquals("candidate-1", payload.path("candidateId").asString());
        assertEquals("Asha Rao", payload.path("candidateName").asString());
        assertEquals("asha@example.com", payload.path("candidateEmail").asString());
        assertEquals("recruiter-1", payload.path("assignedByRecruiterId").asString());
        assertEquals("2026-10-01T09:00:00Z", payload.path("scheduledStart").asString());
        assertEquals("2026-10-03T18:00:00Z", payload.path("expiryTime").asString());
    }

    @Test
    void toleratesAMissingJobTitleWithoutFailing() {
        factory = new OutboxEventFactory(outboxEventRepository, objectMapper);

        AssessmentAssignment assignment = AssessmentAssignment.builder()
                .assignmentId("assignment-2")
                .templateId("template-1")
                .jobId("job-1")
                .candidateId("candidate-2")
                .status(AssignmentStatus.AVAILABLE)
                .build();

        // job-service was unreachable at assignment time (safeGetJob degrades to null) — the event
        // must still be written so the candidate is notified, just without a job title in the message.
        factory.saveAssessmentAssignedEvent(assignment, "Backend Screening", null, "corr-2", "recruiter-1");

        ArgumentCaptor<OutboxEvent> captor = ArgumentCaptor.forClass(OutboxEvent.class);
        verify(outboxEventRepository).save(captor.capture());
        JsonNode payload = objectMapper.readTree(captor.getValue().getPayload()).path("payload");
        assertTrue(payload.path("jobTitle").isNull());
    }
}
