package com.snaphirepro.interview.outbox;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import com.snaphirepro.interview.entity.Interview;
import com.snaphirepro.interview.outbox.event.InterviewEventEnvelope;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class OutboxEventFactory {

    private final OutboxEventRepository outboxEventRepository;
    private final ObjectMapper objectMapper;

    /**
     * @param jobTitle the posting's title, so the candidate's notification can name the job
     *                 ("Your technical interview for Backend Developer..."); left out when unknown
     */
    public void saveInterviewScheduledEvent(Interview interview, String jobTitle, String correlationId, String actorId) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("interviewId", interview.getInterviewId());
        payload.put("applicationId", interview.getApplicationId());
        payload.put("jobId", interview.getJobId());
        payload.put("candidateId", interview.getCandidateId());
        payload.put("scheduledStart", interview.getScheduledStart().toString());
        payload.put("scheduledEnd", interview.getScheduledEnd().toString());
        payload.put("timezone", interview.getTimezone());
        payload.put("roundType", interview.getRoundType().name());
        putIfPresent(payload, "jobTitle", jobTitle);
        
        saveEvent("InterviewScheduled", "interview", interview.getInterviewId(), payload, correlationId, actorId);
    }

    /** @param jobTitle as for {@link #saveInterviewScheduledEvent}; left out when unknown */
    public void saveInterviewRescheduledEvent(Interview interview, Instant previousStart, String jobTitle,
                                              String correlationId, String actorId) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("interviewId", interview.getInterviewId());
        payload.put("applicationId", interview.getApplicationId());
        payload.put("candidateId", interview.getCandidateId());
        payload.put("previousStart", previousStart.toString());
        payload.put("newStart", interview.getScheduledStart().toString());
        payload.put("newEnd", interview.getScheduledEnd().toString());
        payload.put("timezone", interview.getTimezone());
        putIfPresent(payload, "jobTitle", jobTitle);
        
        saveEvent("InterviewRescheduled", "interview", interview.getInterviewId(), payload, correlationId, actorId);
    }

    /** @param jobTitle as for {@link #saveInterviewScheduledEvent}; left out when unknown */
    public void saveInterviewCancelledEvent(Interview interview, String jobTitle, String correlationId, String actorId) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("interviewId", interview.getInterviewId());
        payload.put("applicationId", interview.getApplicationId());
        payload.put("candidateId", interview.getCandidateId());
        payload.put("cancelledBy", actorId);
        putIfPresent(payload, "jobTitle", jobTitle);
        
        saveEvent("InterviewCancelled", "interview", interview.getInterviewId(), payload, correlationId, actorId);
    }
    
    public void saveInterviewCompletedEvent(Interview interview, String correlationId, String actorId) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("interviewId", interview.getInterviewId());
        payload.put("applicationId", interview.getApplicationId());
        payload.put("candidateId", interview.getCandidateId());
        
        saveEvent("InterviewCompleted", "interview", interview.getInterviewId(), payload, correlationId, actorId);
    }
    
    public void saveInterviewFeedbackSubmittedEvent(String interviewId, String applicationId, String jobId, String reviewerId, String correlationId, String actorId) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("interviewId", interviewId);
        payload.put("applicationId", applicationId);
        payload.put("jobId", jobId);
        payload.put("reviewerId", reviewerId);
        
        saveEvent("InterviewFeedbackSubmitted", "interview", interviewId, payload, correlationId, actorId);
    }

    private static void putIfPresent(Map<String, Object> payload, String key, String value) {
        if (value != null && !value.isBlank()) {
            payload.put(key, value);
        }
    }

    private void saveEvent(String eventType,String aggregateType, String aggregateId, Map<String, Object> payload, String correlationId, String actorId) {
        String eventId = UUID.randomUUID().toString();
        InterviewEventEnvelope envelope = InterviewEventEnvelope.builder()
                .eventId(eventId)
                .eventType(eventType)
                .eventVersion(1)
                .occurredAt(Instant.now().toString())
                .producer("interview-service")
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
