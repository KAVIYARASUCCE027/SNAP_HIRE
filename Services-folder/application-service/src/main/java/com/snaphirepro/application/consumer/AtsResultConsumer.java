package com.snaphirepro.application.consumer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.snaphirepro.application.config.AtsEventsRabbitMQConfig;
import com.snaphirepro.application.entity.AtsStatus;
import com.snaphirepro.application.service.ApplicationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * Consumes {@code AtsScoringCompleted} events published by ats-service to
 * {@link AtsEventsRabbitMQConfig#ATS_EVENTS_EXCHANGE}. Exceptions are deliberately swallowed
 * (logged, not rethrown) rather than left to Spring AMQP's default requeue-forever behavior — a
 * malformed or unparseable message would otherwise retry indefinitely and block the queue.
 * {@link ApplicationService#applyAtsResult} is itself idempotent against legitimate redelivery of
 * a well-formed message.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AtsResultConsumer {

    private final ApplicationService applicationService;
    private final ObjectMapper objectMapper;

    @RabbitListener(queues = AtsEventsRabbitMQConfig.ATS_SCORING_COMPLETED_QUEUE)
    public void handle(String messageBody) {
        try {
            JsonNode envelope = objectMapper.readTree(messageBody);
            JsonNode payload = envelope.path("payload");

            String applicationId = textOrNull(payload, "applicationId");
            String statusText = textOrNull(payload, "status");
            String categoryText = textOrNull(payload, "category");
            JsonNode scoreNode = payload.path("overallScore");

            if (applicationId == null || statusText == null) {
                log.error("AtsScoringCompleted event missing required fields, dropping: {}", messageBody);
                return;
            }

            AtsStatus status;
            try {
                status = AtsStatus.valueOf(statusText);
            } catch (IllegalArgumentException e) {
                log.error("Unknown ATS status '{}' in event, dropping", statusText);
                return;
            }

            Integer score = (scoreNode.isMissingNode() || scoreNode.isNull())
                    ? null : (int) Math.round(scoreNode.asDouble());

            applicationService.applyAtsResult(applicationId, status, score, categoryText);
        } catch (Exception e) {
            log.error("Failed to process AtsScoringCompleted event — dropping rather than retrying indefinitely: {}", messageBody, e);
        }
    }

    private String textOrNull(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return (value.isMissingNode() || value.isNull()) ? null : value.asString();
    }
}
