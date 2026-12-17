package com.snaphirepro.assessment.entity;

/** One candidate's relationship to one assessment template for one application — the "assignment"
 * the recruiter creates. This is distinct from AttemptStatus: an assignment can outlive several
 * attempts (e.g. a recruiter-granted retake), and it tracks scheduling/visibility state a
 * candidate sees on their Assessments page even before they start a real attempt. */
public enum AssignmentStatus {
    ASSIGNED,
    AVAILABLE,
    VERIFICATION_PENDING,
    IN_PROGRESS,
    SUBMITTED,
    AUTO_SUBMITTED,
    EXPIRED,
    EVALUATED,
    CANCELLED,
    /** Ended early — by the recruiter from the live proctoring monitor, or automatically when
     * proctoring detected an impostor. Answers up to that point are kept for review. */
    TERMINATED
}
