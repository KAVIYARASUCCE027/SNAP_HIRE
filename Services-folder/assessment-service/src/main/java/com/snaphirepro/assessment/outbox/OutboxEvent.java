package com.snaphirepro.assessment.outbox;

import lombok.Builder;
import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/** Mirrors application-service's OutboxEvent exactly — same transactional-outbox shape, same
 * `outbox_events` collection name (this service's own logical database, so no collision), swept
 * by OutboxPublisher onto the shared `snaphire.events` topic exchange every other domain service
 * already publishes to. */
@Data
@Builder
@Document(collection = "outbox_events")
public class OutboxEvent {
    @Id
    private String id;

    @Indexed(unique = true)
    private String eventId;

    private String eventType;
    private Integer eventVersion;
    private String aggregateType;
    private String aggregateId;
    private String payload;
    private String correlationId;

    private Instant createdAt;
    private Instant publishedAt;

    @Indexed
    private OutboxStatus status;
    private Integer retryCount;
}
