package com.snaphirepro.assessment.outbox.event;

import lombok.Builder;
import lombok.Data;

import java.util.Map;

/** Same standard envelope shape every other service's outbox already produces (see
 * application-service's ApplicationEventEnvelope) — notification-service's consumer deserializes
 * this identically regardless of which service produced it. */
@Data
@Builder
public class AssessmentEventEnvelope {
    private String eventId;
    private String eventType;
    private int eventVersion;
    private String occurredAt;
    private String producer;
    private String correlationId;
    private String actorId;
    private Map<String, Object> payload;
}
