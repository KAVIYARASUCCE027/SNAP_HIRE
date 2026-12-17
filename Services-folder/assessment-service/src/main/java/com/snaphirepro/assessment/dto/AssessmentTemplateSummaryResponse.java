package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.AssessmentTemplateStatus;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;

/** Lightweight row for the recruiter's template list — no section/question content. */
@Data
@Builder
public class AssessmentTemplateSummaryResponse {
    private String templateId;
    private String title;
    private String jobId;
    private AssessmentTemplateStatus status;
    private int totalQuestionCount;
    private double totalMarks;
    private Integer durationMinutes;
    private boolean hasAssignments;
    private Instant createdAt;
    private Instant updatedAt;
}
