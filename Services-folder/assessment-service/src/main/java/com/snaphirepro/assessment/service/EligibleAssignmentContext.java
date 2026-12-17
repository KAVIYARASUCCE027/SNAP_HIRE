package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.client.dto.ApplicationValidationResponse;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import lombok.Builder;
import lombok.Value;

/**
 * Everything AssessmentAssignmentService needs to actually create the AssessmentAssignment,
 * bundled by AssessmentEligibilityService once every condition has passed — so the caller never
 * re-fetches or re-derives data the gate already validated (in particular, never re-reads
 * `application.candidateId`/`jobId` from anywhere other than this trusted result).
 */
@Value
@Builder
public class EligibleAssignmentContext {
    AssessmentTemplate template;
    ApplicationValidationResponse application;
}
