package com.snaphirepro.assessment.dto;

import lombok.Builder;
import lombok.Data;

/** One row per applicationId in a bulk-assign request — success or a specific failure reason,
 * never a single all-or-nothing result, so one ineligible candidate never hides the outcome for
 * the rest of the batch from the recruiter. */
@Data
@Builder
public class BulkAssignOutcome {
    private String applicationId;
    private boolean success;
    private AssessmentAssignmentResponse assignment;
    private String errorCode;
    private String errorMessage;
}
