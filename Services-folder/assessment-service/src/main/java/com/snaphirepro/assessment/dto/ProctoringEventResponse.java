package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.ProctoringEvent;
import com.snaphirepro.assessment.entity.ProctoringEventSource;
import com.snaphirepro.assessment.entity.ProctoringEventType;
import com.snaphirepro.assessment.entity.ProctoringSeverity;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;

@Data
@Builder
public class ProctoringEventResponse {
    private String eventId;
    private ProctoringEventType type;
    private ProctoringSeverity severity;
    private ProctoringEventSource source;
    private String message;
    private String evidenceId;
    private Instant occurredAt;

    public static ProctoringEventResponse from(ProctoringEvent event) {
        return ProctoringEventResponse.builder()
                .eventId(event.getEventId())
                .type(event.getType())
                .severity(event.getSeverity())
                .source(event.getSource())
                .message(event.getMessage())
                .evidenceId(event.getEvidenceId())
                .occurredAt(event.getOccurredAt())
                .build();
    }
}
