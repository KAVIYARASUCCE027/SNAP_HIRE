package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.AssignmentStatus;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;

/**
 * Candidate- and recruiter-facing view of an AssessmentAssignment. The same shape serves both
 * audiences today (nothing here is recruiter-sensitive) — if a recruiter-only field is added
 * later (e.g. internal notes), split this into two DTOs rather than conditionally populating
 * fields, so it's never ambiguous from the code alone what a candidate can see.
 */
@Data
@Builder
public class AssessmentAssignmentResponse {
    private String assignmentId;
    private String templateId;
    private String templateTitle;
    private String jobId;
    private String jobTitle;
    private String applicationId;
    private String candidateId;

    private AssignmentStatus status;
    private Instant scheduledStart;
    private Instant expiryTime;

    private int maxAttempts;
    private int attemptsUsed;
    private boolean resultReleased;

    private Integer durationMinutes;
    private Integer questionCount;
    private java.util.List<String> allowedLanguages;
    private String instructions;

    private Instant createdAt;
}
