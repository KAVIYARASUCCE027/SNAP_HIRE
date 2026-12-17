package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.Instant;
import java.util.List;

/**
 * Bulk-assign the same template/schedule to many applications in one call. Each applicationId is
 * still run through AssessmentEligibilityService individually — bulk assignment is a convenience
 * for the recruiter, never a bypass: one ineligible candidate in the batch fails only that entry
 * (see AssignmentOutcome), the rest still succeed.
 */
@Data
public class BulkAssignAssessmentRequest {
    @NotBlank
    private String templateId;

    @NotEmpty
    private List<@NotBlank String> applicationIds;

    @NotNull
    private Instant scheduledStart;

    @NotNull
    private Instant expiryTime;

    private Integer maxAttempts;
}
