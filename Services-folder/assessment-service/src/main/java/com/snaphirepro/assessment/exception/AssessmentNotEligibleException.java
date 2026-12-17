package com.snaphirepro.assessment.exception;

/**
 * Raised whenever any single condition in the ATS-eligibility gate fails (see
 * AssessmentEligibilityService). Deliberately one exception type carrying a specific, human-
 * readable reason rather than one type per condition — the caller only ever needs to show the
 * recruiter why the assignment was refused, not branch on which exact rule fired. Mapped to 409
 * CONFLICT: the request is well-formed and the caller is authenticated, but the candidate's
 * current state doesn't permit this action right now.
 */
public class AssessmentNotEligibleException extends RuntimeException {
    public AssessmentNotEligibleException(String message) {
        super(message);
    }
}
