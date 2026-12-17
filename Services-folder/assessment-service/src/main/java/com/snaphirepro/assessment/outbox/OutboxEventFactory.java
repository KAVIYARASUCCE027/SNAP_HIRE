package com.snaphirepro.assessment.outbox;

import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.outbox.event.AssessmentEventEnvelope;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Writes domain events to this service's own transactional outbox — same discipline as
 * application-service/interview-service/resume-service: the event row is saved in the SAME
 * MongoDB transaction as the business entity it describes (see AssessmentAssignmentService,
 * which calls this from inside its own transactionTemplate.execute(...) block, right after
 * saving the AssessmentAssignment), so a crash between the two can never happen. OutboxPublisher
 * is the separate, later step that actually reaches RabbitMQ.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OutboxEventFactory {

    private final OutboxEventRepository outboxEventRepository;
    private final ObjectMapper objectMapper;

    /** Fired once per candidate, whether the recruiter assigned to one candidate or as part of a
     * bulk assignment — bulkAssign delegates to assignSingle per applicationId, so this is the
     * single call site for both. notification-service turns this into a candidate-facing
     * "New assessment assigned" notification (see its processAssessmentEvent). */
    public void saveAssessmentAssignedEvent(AssessmentAssignment assignment, String templateTitle, String jobTitle,
                                            String correlationId, String actorId) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("assignmentId", assignment.getAssignmentId());
        payload.put("templateId", assignment.getTemplateId());
        payload.put("templateTitle", templateTitle);
        payload.put("jobId", assignment.getJobId());
        payload.put("jobTitle", jobTitle);
        payload.put("candidateId", assignment.getCandidateId());
        payload.put("candidateName", assignment.getCandidateName());
        payload.put("candidateEmail", assignment.getCandidateEmail());
        payload.put("scheduledStart", assignment.getScheduledStart() != null ? assignment.getScheduledStart().toString() : null);
        payload.put("expiryTime", assignment.getExpiryTime() != null ? assignment.getExpiryTime().toString() : null);
        payload.put("assignedByRecruiterId", assignment.getAssignedByRecruiterId());
        saveEvent("AssessmentAssigned", "assessment_assignment", assignment.getAssignmentId(), payload, correlationId, actorId);
    }

    private void saveEvent(String eventType, String aggregateType, String aggregateId, Map<String, Object> payload,
                           String correlationId, String actorId) {
        String eventId = UUID.randomUUID().toString();
        AssessmentEventEnvelope envelope = AssessmentEventEnvelope.builder()
                .eventId(eventId)
                .eventType(eventType)
                .eventVersion(1)
                .occurredAt(Instant.now().toString())
                .producer("assessment-service")
                .correlationId(correlationId)
                .actorId(actorId)
                .payload(payload)
                .build();

        try {
            OutboxEvent outboxEvent = OutboxEvent.builder()
                    .eventId(eventId)
                    .eventType(eventType)
                    .eventVersion(1)
                    .aggregateType(aggregateType)
                    .aggregateId(aggregateId)
                    .payload(objectMapper.writeValueAsString(envelope))
                    .correlationId(correlationId)
                    .createdAt(Instant.now())
                    .status(OutboxStatus.PENDING)
                    .retryCount(0)
                    .build();

            outboxEventRepository.save(outboxEvent);
            log.info("Saved OutboxEvent: {} for aggregate: {}", eventType, aggregateId);
        } catch (JacksonException e) {
            // Serialization of our own, already-validated payload failing would be a programming
            // error, not a transient condition — surfacing it (rather than silently dropping the
            // event) matches application-service's identical factory.
            log.error("Failed to serialize event payload for eventType: {}", eventType, e);
            throw new RuntimeException("Failed to serialize event payload", e);
        }
    }
}
