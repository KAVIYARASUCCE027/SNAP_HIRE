package com.snaphirepro.assessment.messaging;

import com.snaphirepro.assessment.config.KafkaConfig;
import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.ProctoringEvent;
import com.snaphirepro.assessment.outbox.event.AssessmentEventEnvelope;
import com.snaphirepro.assessment.repository.AssessmentAssignmentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.util.HashMap;
import java.util.Map;

/**
 * Publishes every ProctoringEvent (AI violations, browser events, recruiter warnings, automatic
 * and manual termination) onto Kafka, in addition to the durable Mongo row ProctoringRecorder
 * already writes. This is deliberately NOT routed through the RabbitMQ outbox those business
 * events (AssessmentAssigned) use:
 *
 *  - RabbitMQ + outbox is for one-shot, must-not-be-lost business events, guaranteed by writing
 *    the outbox row in the same Mongo transaction as the entity it describes.
 *  - This is a continuous, per-attempt, high-frequency telemetry stream where the durable record
 *    ALREADY exists (ProctoringEvent in Mongo, written just before this is called) — Kafka's job
 *    here is fan-out to independent real-time consumers (today: notification-service's live
 *    recruiter alert; a future consumer could replace the monitor's REST polling, or feed an
 *    analytics/audit pipeline) with replay, not durability of the one-and-only copy.
 *
 * Publishing is therefore best-effort and non-blocking: a Kafka outage never blocks the candidate's
 * exam request (see application.yml's producer.properties.max.block.ms) and never loses the event
 * itself, since ProctoringRecorder already saved it — only this event's real-time fan-out is
 * delayed until the next one, or lost for consumers that don't independently reconcile from Mongo.
 * See docs/architecture/kafka-topology.md.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ProctoringEventPublisher {

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final AssessmentAssignmentRepository assignmentRepository;
    private final ObjectMapper objectMapper;

    public void publish(ProctoringEvent event) {
        try {
            String recruiterId = assignmentRepository.findByAssignmentId(event.getAssignmentId())
                    .map(AssessmentAssignment::getAssignedByRecruiterId)
                    .orElse(null);

            Map<String, Object> payload = new HashMap<>();
            payload.put("attemptId", event.getAttemptId());
            payload.put("assignmentId", event.getAssignmentId());
            payload.put("templateId", event.getTemplateId());
            payload.put("candidateId", event.getCandidateId());
            payload.put("assignedByRecruiterId", recruiterId);
            payload.put("type", event.getType().name());
            payload.put("severity", event.getSeverity().name());
            payload.put("source", event.getSource().name());
            payload.put("message", event.getMessage());
            payload.put("evidenceId", event.getEvidenceId());

            AssessmentEventEnvelope envelope = AssessmentEventEnvelope.builder()
                    .eventId(event.getEventId())
                    .eventType("ProctoringEvent." + event.getType().name())
                    .eventVersion(1)
                    .occurredAt(event.getOccurredAt().toString())
                    .producer("assessment-service")
                    .correlationId(event.getAttemptId())
                    .actorId(event.getActorId())
                    .payload(payload)
                    .build();

            // Keyed by attemptId so every event for one attempt lands on the same partition —
            // notification-service's consumer sees them in the order they actually occurred.
            kafkaTemplate.send(KafkaConfig.PROCTORING_EVENTS_TOPIC, event.getAttemptId(),
                    objectMapper.writeValueAsString(envelope));
        } catch (Exception e) {
            log.warn("Failed to publish proctoring event {} to Kafka — the event is still recorded in Mongo, "
                    + "only its real-time fan-out is affected", event.getEventId(), e);
        }
    }
}
