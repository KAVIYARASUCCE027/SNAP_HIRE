package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/** One entry on a candidate's proctoring timeline. Immutable once written. */
@Data
@Builder
@Document(collection = "proctoring_events")
@CompoundIndex(name = "attempt_occurred_idx", def = "{'attemptId': 1, 'occurredAt': -1}")
public class ProctoringEvent {

    @Id
    private String id;

    @Indexed(unique = true)
    private String eventId;

    private String attemptId;

    @Indexed
    private String templateId;

    private String assignmentId;
    private String candidateId;

    private ProctoringEventType type;
    private ProctoringSeverity severity;
    private ProctoringEventSource source;
    private String message;

    /** Webcam frame captured when this event was detected (AI events only), see ProctoringEvidence. */
    private String evidenceId;

    /** Recruiter id for RECRUITER_WARNING / manual termination, otherwise null. */
    private String actorId;

    private Instant occurredAt;
}
