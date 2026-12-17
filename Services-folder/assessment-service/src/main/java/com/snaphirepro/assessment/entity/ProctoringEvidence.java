package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/**
 * A webcam image kept as proctoring evidence — the web equivalent of the standalone system's
 * `cheating/` folder. Stored in its own collection (a JPEG is tens of KB) so session and event
 * documents stay small enough to list quickly on the live monitor.
 *
 * `templateId` is denormalised onto every image so the recruiter-side ownership check is one
 * lookup, never a walk from evidence to attempt to assignment to template.
 */
@Data
@Builder
@Document(collection = "proctoring_evidence")
public class ProctoringEvidence {

    public enum Kind {
        /** Identity-verification photo taken before the attempt starts. */
        REFERENCE,
        /** Frame on which one or more violations were detected. */
        VIOLATION,
        /** Most recent frame, overwritten every analysis cycle — the monitor's live view. */
        LATEST
    }

    /** Equal to evidenceId. For LATEST it is `latest-<attemptId>`, so each frame replaces the last. */
    @Id
    private String evidenceId;

    @Indexed
    private String attemptId;

    private String templateId;
    private String candidateId;

    private Kind kind;
    private String contentType;
    private byte[] data;
    private Instant capturedAt;

    public static String latestIdFor(String attemptId) {
        return "latest-" + attemptId;
    }
}
