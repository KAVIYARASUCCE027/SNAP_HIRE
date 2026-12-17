package com.snaphirepro.assessment.client.dto;

import lombok.Data;

import java.util.Set;

/** Minimal read of an application-service Application — mirrors interview-service's
 * ApplicationValidationResponse, extended with the two fields this service's eligibility gate
 * needs: `status` (the real, recruiter-driven SHORTLISTED decision) and `atsStatus` (whether the
 * automated ATS scoring pipeline itself has reached a terminal outcome — see
 * AssessmentEligibilityService for why both are checked independently). `atsStatus` is only
 * populated in application-service's response for the owning recruiter or ADMIN, matching every
 * other recruiter-only field this codebase already gates the same way. */
@Data
public class ApplicationValidationResponse {
    private static final Set<String> TERMINAL_ATS_STATUSES = Set.of("SCORED", "FAILED", "NO_RESUME");

    private String applicationId;
    private String jobId;
    private String candidateId;
    private String status;
    private String atsStatus;
    private String candidateName;
    private String candidateEmail;

    public boolean isShortlisted() {
        return "SHORTLISTED".equals(status);
    }

    /** True once the ATS pipeline has reached ANY terminal outcome for this application — scored,
     * failed, or found no resume attached. False while still PENDING, or if application-service
     * didn't return the field at all (e.g. the caller wasn't authorized to see it). */
    public boolean isAtsScanCompleted() {
        return atsStatus != null && TERMINAL_ATS_STATUSES.contains(atsStatus);
    }
}
