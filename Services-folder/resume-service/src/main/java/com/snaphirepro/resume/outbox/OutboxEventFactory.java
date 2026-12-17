package com.snaphirepro.resume.outbox;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import com.snaphirepro.resume.model.Resume;
import com.snaphirepro.resume.outbox.event.ResumeEventEnvelope;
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
     * Announces that a resume finished (successfully or not) structured parsing, so other
     * services — chiefly ai-service's ATS scoring consumer — know the parsed data is ready to
     * read. This is separate from the request-thread "don't block the upload response" concern,
     * which {@code @Async} already solves inside this service; this event is purely cross-service
     * fan-out, published only once the async parse has actually completed.
     */
    public void saveResumeParsedEvent(Resume resume, String correlationId, String actorId) {
        Map<String, Object> payload = Map.of(
            "resumeId", resume.getResumeId(),
            "candidateId", resume.getCandidateId(),
            "parsingStatus", resume.getParsingStatus().name()
        );
        saveEvent("ResumeParsed", "resume", resume.getResumeId(), payload, correlationId, actorId);
    }

    private void saveEvent(String eventType, String aggregateType, String aggregateId, Map<String, Object> payload, String correlationId, String actorId) {
        String eventId = UUID.randomUUID().toString();
        ResumeEventEnvelope envelope = ResumeEventEnvelope.builder()
                .eventId(eventId)
                .eventType(eventType)
                .eventVersion(1)
                .occurredAt(Instant.now().toString())
                .producer("resume-service")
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
