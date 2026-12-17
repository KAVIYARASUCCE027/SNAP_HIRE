package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.CandidateAnswer;
import com.snaphirepro.assessment.entity.CodeEvaluation;
import com.snaphirepro.assessment.entity.QuestionOption;
import com.snaphirepro.assessment.entity.QuestionOutcome;
import com.snaphirepro.assessment.entity.QuestionType;
import lombok.Builder;
import lombok.Data;

import java.util.List;

/** Recruiter drill-down for one attempt: live status, the full proctoring timeline, and answer
 * review (including correct options and grading guidance — recruiter-only data). */
@Data
@Builder
public class MonitorAttemptDetailResponse {
    private String templateId;
    private String templateTitle;
    private double totalMarks;
    private MonitorCandidateResponse candidate;
    private String referenceEvidenceId;
    private List<ProctoringEventResponse> events;
    private List<QuestionReview> questionReviews;

    @Data
    @Builder
    public static class QuestionReview {
        private String questionId;
        private String sectionTitle;
        private String title;
        private String description;
        private QuestionType type;
        private double marks;
        private QuestionOutcome outcome;
        /** Null for PENDING_REVIEW questions. */
        private Double awardedMarks;
        private CandidateAnswer answer;
        /** Coding/debugging: the judged code, every test case shown, hidden ones included. */
        private CodeEvaluation codeEvaluation;
        private List<QuestionOption> options;
        private String gradingGuidance;
    }
}
