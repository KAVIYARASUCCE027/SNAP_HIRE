package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.AssessmentQuestionCandidateView;
import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.CandidateAnswer;
import com.snaphirepro.assessment.entity.SubmissionType;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Everything the candidate's exam page needs. Questions are AssessmentQuestionCandidateView only —
 * correct options, hidden test cases, reference SQL and grading guidance cannot appear here because
 * those fields do not exist on that type. Questions are withheld entirely until the attempt is ACTIVE.
 */
@Data
@Builder
public class AttemptWorkspaceResponse {
    private String attemptId;
    private String assignmentId;
    private String templateTitle;
    private String instructions;

    private AttemptStatus status;
    private int attemptNumber;
    private int maxAttempts;
    private Integer durationMinutes;

    private boolean consentGiven;
    private boolean verificationCompleted;

    private Instant startedAt;
    private Instant scheduledDeadline;
    /** Server-computed; the page counts down from this and re-syncs on every proctoring response. */
    private Long remainingSeconds;
    private Instant serverTime;

    private List<WorkspaceQuestion> questions;
    private Map<String, CandidateAnswer> answers;
    /** questionId -> the latest "Submit" of a coding/debugging question, hidden cases redacted. */
    private Map<String, CodeRunResponse> codeSubmissions;
    private int totalQuestions;

    private ProctoringConfig proctoring;

    private Instant submittedAt;
    private SubmissionType submissionType;
    private String terminationReason;

    @Data
    @Builder
    public static class WorkspaceQuestion {
        private String sectionId;
        private String sectionTitle;
        private AssessmentQuestionCandidateView question;
    }

    @Data
    @Builder
    public static class ProctoringConfig {
        private int frameIntervalSeconds;
        private boolean identityVerificationAvailable;
    }
}
