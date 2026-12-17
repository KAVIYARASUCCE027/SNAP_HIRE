package com.snaphirepro.interview.outbox;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.AmqpConnectException;
import org.springframework.amqp.core.AmqpTemplate;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;

@Slf4j
@Service
@EnableScheduling
@RequiredArgsConstructor
public class OutboxPublisher {

    private final OutboxEventRepository outboxEventRepository;
    private final AmqpTemplate amqpTemplate;

    private static final String EXCHANGE = "snaphire.events";

    @Scheduled(fixedDelay = 5000)
    public void publishPendingEvents() {
        List<OutboxEvent> pendingEvents = outboxEventRepository.findByStatusOrderByCreatedAtAsc(OutboxStatus.PENDING);
        
        for (OutboxEvent event : pendingEvents) {
            try {
                String routingKey = getRoutingKey(event.getEventType());
                
                Message message = MessageBuilder.withBody(event.getPayload().getBytes())
                        .setContentType(MessageProperties.CONTENT_TYPE_JSON)
                        .setMessageId(event.getEventId())
                        .setCorrelationId(event.getCorrelationId())
                        .build();

                amqpTemplate.send(EXCHANGE, routingKey, message);

                event.setStatus(OutboxStatus.PUBLISHED);
                event.setPublishedAt(Instant.now());
                outboxEventRepository.save(event);
                
                log.info("Successfully published event {} to routing key {}", event.getEventId(), routingKey);
                
            } catch (AmqpConnectException e) {
                // Broker unreachable: every remaining send in this run would fail the same way.
                recordFailedAttempt(event, e);
                break;
            } catch (Exception e) {
                recordFailedAttempt(event, e);
            }
        }
    }

    /**
     * The event stays PENDING and is sent again on the next run: the outbox promises at-least-once
     * delivery, and consumers de-duplicate by eventId. Events used to be marked FAILED after three
     * attempts — about 15 seconds of RabbitMQ downtime — and were then never delivered at all.
     */
    private void recordFailedAttempt(OutboxEvent event, Exception e) {
        int attempts = (event.getRetryCount() == null ? 0 : event.getRetryCount()) + 1;
        event.setRetryCount(attempts);
        if (attempts == 1) {
            log.error("Failed to publish event {}; it stays pending and will be retried", event.getEventId(), e);
        } else {
            log.warn("Publishing event {} failed again (attempt {}): {}", event.getEventId(), attempts, e.getMessage());
        }
        try {
            outboxEventRepository.save(event);
        } catch (Exception saveError) {
            log.warn("Could not record the failed publish attempt for event {}", event.getEventId(), saveError);
        }
    }

    private String getRoutingKey(String eventType) {
        return switch (eventType) {
            case "InterviewScheduled" -> "interview.scheduled";
            case "InterviewRescheduled" -> "interview.rescheduled";
            case "InterviewCancelled" -> "interview.cancelled";
            case "InterviewCompleted" -> "interview.completed";
            case "InterviewFeedbackSubmitted" -> "interview.feedback.submitted";
            default -> "interview.unknown";
        };
    }
}
