package com.snaphirepro.assessment.entity;

/** One concrete run at an assignment — created only after the backend independently reconfirms
 * every eligibility condition, verification, and consent (see AssessmentEligibilityService and
 * AttemptLifecycleService). Server-authoritative: the timer, submission, and evaluation state all
 * live here, never trusting anything the client reports about its own progress. */
public enum AttemptStatus {
    NOT_STARTED,
    ACTIVE,
    SUBMITTING,
    SUBMITTED,
    EVALUATING,
    EVALUATED,
    TERMINATED
}
