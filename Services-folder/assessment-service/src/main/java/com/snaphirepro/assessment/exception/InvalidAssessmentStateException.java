package com.snaphirepro.assessment.exception;

/** Raised on any attempted state transition not present in the allowed-transition tables in
 * AssessmentTemplateStatus/AssignmentStatus/AttemptStatus. Mapped to 409 CONFLICT. */
public class InvalidAssessmentStateException extends RuntimeException {
    public InvalidAssessmentStateException(String message) {
        super(message);
    }
}
