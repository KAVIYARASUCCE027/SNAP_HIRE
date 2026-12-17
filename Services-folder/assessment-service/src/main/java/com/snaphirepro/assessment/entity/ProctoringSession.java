package com.snaphirepro.assessment.entity;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Live proctoring state for one attempt: the candidate's face reference, running violation
 * counters, the latest analysis, and warnings queued by the recruiter. Several writers touch this
 * document concurrently (frame analysis, browser events, the recruiter's monitor), so it is only
 * ever changed through targeted atomic MongoDB updates in ProctoringRecorder — never load-modify-save.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Document(collection = "proctoring_sessions")
public class ProctoringSession {

    @Id
    private String attemptId;

    @Indexed
    private String templateId;

    private String assignmentId;
    private String candidateId;

    /** 128-d face_recognition encoding of the verification photo. Biometric data — never returned
     * by any API, only forwarded to proctoring-service for comparison. */
    private List<Double> referenceEncoding;
    private String referenceEvidenceId;
    /** False when proctoring-service could not run face recognition (its dlib dependency is
     * missing) — the monitor shows identity as "not verified" rather than "verified". */
    private boolean identityVerificationAvailable;

    private Instant lastFrameAt;
    private long framesAnalyzed;
    private FrameAnalysis lastAnalysis;

    /** Consecutive analysed frames whose face did not match the reference; reset by a match. */
    private int consecutiveFaceMismatches;

    private int violationCount;
    /** Sum of ProctoringSeverity.riskWeight over every violation; the monitor caps it at 100. */
    private int riskPoints;
    @Builder.Default
    private Map<String, Integer> violationCounts = new HashMap<>();
    /** Per event type, when it was last recorded — the atomic cooldown check in ProctoringRecorder. */
    @Builder.Default
    private Map<String, Instant> lastEventAt = new HashMap<>();

    /** Recruiter warnings not yet delivered to the candidate's exam page. */
    @Builder.Default
    private List<RecruiterWarning> pendingWarnings = new ArrayList<>();

    private Instant createdAt;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FrameAnalysis {
        private Integer faceCount;
        private Integer personCount;
        private Boolean phoneDetected;
        private String gaze;
        private boolean identityChecked;
        private Boolean identityMatched;
        private List<String> violationTypes;
        private Integer processingMs;
        private Instant analyzedAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RecruiterWarning {
        private String message;
        private String sentBy;
        private Instant sentAt;
    }
}
