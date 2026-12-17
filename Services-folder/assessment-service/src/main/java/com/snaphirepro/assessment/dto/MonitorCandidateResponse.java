package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.AssignmentStatus;
import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.ProctoringSession;
import com.snaphirepro.assessment.entity.SubmissionType;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.Map;

/** One candidate row on the recruiter's live proctoring monitor. */
@Data
@Builder
public class MonitorCandidateResponse {
    private String assignmentId;
    private String applicationId;
    private String candidateId;
    private String candidateName;
    private String candidateEmail;
    private AssignmentStatus assignmentStatus;
    private Instant scheduledStart;
    private Instant expiryTime;
    private int attemptsUsed;
    private int maxAttempts;

    /** Latest attempt, or null if the candidate hasn't opened the assessment yet. */
    private AttemptSummary attempt;
    /** Null until an attempt exists. */
    private ProctoringSummary proctoring;

    @Data
    @Builder
    public static class AttemptSummary {
        private String attemptId;
        private int attemptNumber;
        private AttemptStatus status;
        private Instant startedAt;
        private Instant scheduledDeadline;
        private Instant submittedAt;
        private SubmissionType submissionType;
        private Long remainingSeconds;
        private int answeredCount;
        private int totalQuestions;
        private Double autoScore;
        private Double autoGradableMarks;
        private Integer pendingManualReviewCount;
        private String terminationReason;
    }

    public enum FeedStatus {
        /** A frame arrived within proctoring.stale-feed-seconds. */
        LIVE,
        /** The attempt is active but frames stopped — camera blocked, tab closed, or connection lost. */
        STALE,
        /** The attempt is not active, so no feed is expected. */
        OFFLINE
    }

    public enum RiskLevel { LOW, MEDIUM, HIGH }

    @Data
    @Builder
    public static class ProctoringSummary {
        private boolean verificationCompleted;
        private boolean identityVerificationAvailable;
        private FeedStatus feedStatus;
        private Instant lastFrameAt;
        private long framesAnalyzed;
        private int violationCount;
        /** 0-100. */
        private int riskScore;
        private RiskLevel riskLevel;
        private Map<String, Integer> violationCounts;
        private ProctoringSession.FrameAnalysis lastAnalysis;
    }
}
