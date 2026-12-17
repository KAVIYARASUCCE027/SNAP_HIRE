package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.AssessmentSection;
import com.snaphirepro.assessment.entity.AssessmentTemplateStatus;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;

/**
 * The recruiter-owner's full view — sections/questions (including hidden test cases and correct
 * MCQ options) are returned as-is, unredacted, because only the owning recruiter or an ADMIN can
 * ever reach the endpoint that returns this type (see AssessmentTemplateController's
 * @PreAuthorize + ownership check inside the service). This type must NEVER be returned from any
 * candidate-facing endpoint — those use AssessmentQuestionCandidateView instead.
 */
@Data
@Builder
public class AssessmentTemplateResponse {
    private String templateId;
    private String recruiterId;
    private String jobId;
    private String title;
    private String description;
    private String instructions;
    private AssessmentTemplateStatus status;
    private Integer durationMinutes;
    private List<String> allowedLanguages;
    private boolean randomizeQuestions;
    private boolean randomizeMcqOptions;
    private int defaultMaxAttempts;
    private List<AssessmentSection> sections;
    private double totalMarks;
    private int totalQuestionCount;
    private boolean hasAssignments;
    private boolean locked;
    private Instant createdAt;
    private Instant updatedAt;
    private Instant publishedAt;
    private Instant archivedAt;
}
