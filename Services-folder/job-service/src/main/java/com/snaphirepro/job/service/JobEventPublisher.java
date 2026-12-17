package com.snaphirepro.job.service;

import tools.jackson.databind.ObjectMapper;
import com.snaphirepro.job.config.RabbitMQConfig;
import com.snaphirepro.job.entity.Job;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.core.AmqpTemplate;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Publishes job lifecycle events to the shared RabbitMQ topic exchange.
 * The notification-service consumer picks these up and broadcasts them
 * over Socket.IO to all connected candidates.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class JobEventPublisher {

    private final AmqpTemplate amqpTemplate;
    private final ObjectMapper objectMapper;

    /**
     * Publishes a {@code JobPublished} event so the notification-service can
     * broadcast the new job to all connected candidates in real-time.
     *
     * @param job the job entity that was just published
     */
    public void publishJobPublishedEvent(Job job) {
        try {
            String eventId = UUID.randomUUID().toString();
            String correlationId = UUID.randomUUID().toString();

            // Build the job payload (the fields the frontend needs)
            Map<String, Object> payload = new HashMap<>();
            payload.put("jobId", job.getJobId());
            payload.put("title", job.getTitle());
            payload.put("companyName", job.getCompanyName());
            payload.put("location", job.getLocation());
            payload.put("employmentType", job.getEmploymentType());
            payload.put("workMode", job.getWorkMode());
            payload.put("experienceMin", job.getExperienceMin());
            payload.put("experienceMax", job.getExperienceMax());
            payload.put("salaryMin", job.getSalaryMin());
            payload.put("salaryMax", job.getSalaryMax());
            payload.put("currency", job.getCurrency());
            payload.put("skills", job.getSkills());
            payload.put("preferredSkills", job.getPreferredSkills());
            payload.put("status", job.getStatus());
            payload.put("publishedAt", job.getPublishedAt() != null ? job.getPublishedAt().toString() : Instant.now().toString());
            payload.put("createdAt", job.getCreatedAt() != null ? job.getCreatedAt().toString() : Instant.now().toString());
            payload.put("applicationDeadline", job.getApplicationDeadline() != null ? job.getApplicationDeadline().toString() : null);
            payload.put("recruiterId", job.getRecruiterId());

            // Wrap in the standard EventEnvelope consumed by notification-service
            Map<String, Object> envelope = new HashMap<>();
            envelope.put("eventId", eventId);
            envelope.put("eventType", "JobPublished");
            envelope.put("eventVersion", 1);
            envelope.put("occurredAt", Instant.now().toString());
            envelope.put("producer", "job-service");
            envelope.put("correlationId", correlationId);
            envelope.put("actorId", job.getRecruiterId());
            envelope.put("payload", payload);

            String json = objectMapper.writeValueAsString(envelope);

            Message message = MessageBuilder.withBody(json.getBytes())
                    .setContentType(MessageProperties.CONTENT_TYPE_JSON)
                    .setMessageId(eventId)
                    .setCorrelationId(correlationId)
                    .build();

            amqpTemplate.send(RabbitMQConfig.EXCHANGE, RabbitMQConfig.JOB_PUBLISHED_ROUTING_KEY, message);

            log.info("Published JobPublished event {} for job {}", eventId, job.getJobId());

        } catch (Exception e) {
            // Log but don't fail the publish operation — the HTTP response must succeed
            log.error("Failed to publish JobPublished event for job {}: {}", job.getJobId(), e.getMessage(), e);
        }
    }
}
