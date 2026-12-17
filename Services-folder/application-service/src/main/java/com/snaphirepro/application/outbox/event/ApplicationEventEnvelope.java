package com.snaphirepro.application.outbox.event;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class ApplicationEventEnvelope {
    private String eventId;
    private String eventType;
    private Integer eventVersion;
    private String occurredAt;
    private String producer;
    private String correlationId;
    private String actorId;
    private Object payload;
}
