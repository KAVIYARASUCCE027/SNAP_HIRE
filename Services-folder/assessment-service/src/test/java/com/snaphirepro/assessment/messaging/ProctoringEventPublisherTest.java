package com.snaphirepro.assessment.messaging;

import com.snaphirepro.assessment.config.KafkaConfig;
import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssignmentStatus;
import com.snaphirepro.assessment.entity.ProctoringEvent;
import com.snaphirepro.assessment.entity.ProctoringEventSource;
import com.snaphirepro.assessment.entity.ProctoringEventType;
import com.snaphirepro.assessment.entity.ProctoringSeverity;
import com.snaphirepro.assessment.repository.AssessmentAssignmentRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.kafka.core.KafkaTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Proves the payload actually sent to Kafka is what notification-service's proctoring consumer
 * expects (assignedByRecruiterId denormalized in, same envelope shape as the RabbitMQ outbox), and
 * that a Kafka failure never escapes — ProctoringRecorder.recordEvent calls this synchronously
 * inline with saving the Mongo row, so a thrown exception here would fail the candidate's request.
 */
@ExtendWith(MockitoExtension.class)
class ProctoringEventPublisherTest {

    @Mock
    private KafkaTemplate<String, String> kafkaTemplate;

    @Mock
    private AssessmentAssignmentRepository assignmentRepository;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private ProctoringEventPublisher publisher;

    private static ProctoringEvent violationEvent() {
        return ProctoringEvent.builder()
                .eventId("event-1")
                .attemptId("attempt-1")
                .assignmentId("assignment-1")
                .templateId("template-1")
                .candidateId("candidate-1")
                .type(ProctoringEventType.PHONE_DETECTED)
                .severity(ProctoringSeverity.HIGH)
                .source(ProctoringEventSource.AI)
                .message("Mobile phone detected")
                .evidenceId("evidence-1")
                .occurredAt(Instant.parse("2026-09-16T10:00:00Z"))
                .build();
    }

    @Test
    void publishesToTheProctoringTopicKeyedByAttemptIdWithTheRecruiterDenormalizedIn() {
        publisher = new ProctoringEventPublisher(kafkaTemplate, assignmentRepository, objectMapper);
        when(assignmentRepository.findByAssignmentId("assignment-1")).thenReturn(Optional.of(
                AssessmentAssignment.builder().assignmentId("assignment-1").assignedByRecruiterId("recruiter-1")
                        .status(AssignmentStatus.AVAILABLE).build()));

        publisher.publish(violationEvent());

        ArgumentCaptor<String> keyCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> valueCaptor = ArgumentCaptor.forClass(String.class);
        verify(kafkaTemplate).send(eq(KafkaConfig.PROCTORING_EVENTS_TOPIC), keyCaptor.capture(), valueCaptor.capture());
        assertEquals("attempt-1", keyCaptor.getValue());

        JsonNode envelope = objectMapper.readTree(valueCaptor.getValue());
        assertEquals("ProctoringEvent.PHONE_DETECTED", envelope.path("eventType").asString());
        assertEquals("assessment-service", envelope.path("producer").asString());
        assertEquals("event-1", envelope.path("eventId").asString());
        assertEquals("attempt-1", envelope.path("correlationId").asString());

        JsonNode payload = envelope.path("payload");
        assertEquals("attempt-1", payload.path("attemptId").asString());
        assertEquals("assignment-1", payload.path("assignmentId").asString());
        assertEquals("candidate-1", payload.path("candidateId").asString());
        assertEquals("recruiter-1", payload.path("assignedByRecruiterId").asString());
        assertEquals("PHONE_DETECTED", payload.path("type").asString());
        assertEquals("HIGH", payload.path("severity").asString());
        assertEquals("AI", payload.path("source").asString());
        assertEquals("evidence-1", payload.path("evidenceId").asString());
    }

    @Test
    void toleratesAnUnknownAssignmentByLeavingTheRecruiterFieldNull() {
        publisher = new ProctoringEventPublisher(kafkaTemplate, assignmentRepository, objectMapper);
        when(assignmentRepository.findByAssignmentId("assignment-1")).thenReturn(Optional.empty());

        publisher.publish(violationEvent());

        ArgumentCaptor<String> valueCaptor = ArgumentCaptor.forClass(String.class);
        verify(kafkaTemplate).send(anyString(), anyString(), valueCaptor.capture());
        JsonNode payload = objectMapper.readTree(valueCaptor.getValue()).path("payload");
        assertTrue(payload.path("assignedByRecruiterId").isNull());
    }

    @Test
    void neverThrowsWhenKafkaIsUnreachable() {
        publisher = new ProctoringEventPublisher(kafkaTemplate, assignmentRepository, objectMapper);
        when(assignmentRepository.findByAssignmentId(anyString())).thenReturn(Optional.empty());
        when(kafkaTemplate.send(anyString(), anyString(), anyString())).thenThrow(new org.apache.kafka.common.errors.TimeoutException("no broker"));

        publisher.publish(violationEvent());

        verify(kafkaTemplate).send(any(), any(), any());
        // No exception propagates — the Mongo write ProctoringRecorder already made stands on its own.
        verify(assignmentRepository, never()).save(any());
    }
}
