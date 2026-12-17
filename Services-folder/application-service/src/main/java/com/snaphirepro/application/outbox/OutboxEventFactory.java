package com.snaphirepro.application.outbox;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import com.snaphirepro.application.entity.Application;
import com.snaphirepro.application.outbox.event.ApplicationEventEnvelope;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class OutboxEventFactory {

    private final OutboxEventRepository outboxEventRepository;
    private final ObjectMapper objectMapper;

    /**
     * @param jobTitle      the posting's title, so the candidate's notification can name the job
     *                      ("Your application for Backend Developer..."); left out of the payload when unknown
     * @param recruiterId   the user id of the recruiter who owns the job, so notification-service can tell
     *                      them about the new applicant; left out when unknown
     * @param candidateName the applicant's name for that notification; left out when unknown
     */
    public void saveApplicationSubmittedEvent(Application application, String jobTitle, String recruiterId,
                                              String candidateName, String correlationId, String actorId) {
        // resumeId feeds ats-service's scoring consumer directly from this payload rather than a
        // follow-up HTTP call back to this service — keeps ATS scoring able to proceed even if
        // this service is momentarily down by the time the event is processed.
        Map<String, Object> payload = new java.util.HashMap<>();
        payload.put("applicationId", application.getApplicationId());
        payload.put("jobId", application.getJobId());
        payload.put("candidateId", application.getCandidateId());
        payload.put("resumeId", application.getResumeId());
        payload.put("status", application.getStatus().name());
        putIfPresent(payload, "jobTitle", jobTitle);
        putIfPresent(payload, "recruiterId", recruiterId);
        putIfPresent(payload, "candidateName", candidateName);
        saveEvent("ApplicationSubmitted", "application", application.getApplicationId(), payload, correlationId, actorId);
    }

    /** @param jobTitle as for {@link #saveApplicationSubmittedEvent}; left out of the payload when unknown */
    public void saveApplicationStatusChangedEvent(Application application, String previousStatus, String jobTitle,
                                                  String correlationId, String actorId) {
        Map<String, Object> payload = new java.util.HashMap<>();
        payload.put("applicationId", application.getApplicationId());
        payload.put("jobId", application.getJobId());
        payload.put("candidateId", application.getCandidateId());
        payload.put("previousStatus", previousStatus);
        payload.put("newStatus", application.getStatus().name());
        payload.put("changedBy", actorId);
        putIfPresent(payload, "jobTitle", jobTitle);
        saveEvent("ApplicationStatusChanged", "application", application.getApplicationId(), payload, correlationId, actorId);
    }

    public void saveApplicationWithdrawnEvent(Application application, String correlationId, String actorId) {
        Map<String, Object> payload = Map.of(
            "applicationId", application.getApplicationId(),
            "jobId", application.getJobId(),
            "candidateId", application.getCandidateId(),
            "withdrawnBy", actorId
        );
        saveEvent("ApplicationWithdrawn", "application", application.getApplicationId(), payload, correlationId, actorId);
    }

    private static void putIfPresent(Map<String, Object> payload, String key, String value) {
        if (value != null && !value.isBlank()) {
            payload.put(key, value);
        }
    }

    private void saveEvent(String eventType, String aggregateType, String aggregateId, Map<String, Object> payload, String correlationId, String actorId) {
        String eventId = UUID.randomUUID().toString();
        ApplicationEventEnvelope envelope = ApplicationEventEnvelope.builder()
                .eventId(eventId)
                .eventType(eventType)
                .eventVersion(1)
                .occurredAt(Instant.now().toString())
                .producer("application-service")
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
            log.error("Failed to serialize event payload for eventType: {}", eventType, e);
            throw new RuntimeException("Failed to serialize event payload", e);
        }
    }
}
