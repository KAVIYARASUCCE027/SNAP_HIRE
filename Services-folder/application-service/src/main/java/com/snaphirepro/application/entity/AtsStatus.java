package com.snaphirepro.application.entity;

/**
 * ATS scoring state, tracked ORTHOGONALLY to {@link ApplicationStatus} — never merged into that
 * enum. ApplicationLifecycleService's transition guards (e.g. reviewApplication() requiring
 * status == SUBMITTED) must keep working exactly as they do today regardless of whether ATS
 * scoring has run yet; the ATS is a screening/ranking signal attached to an application, never a
 * gate the application's own pipeline status has to pass through.
 */
public enum AtsStatus {
    /** Awaiting ats-service's scoring result. */
    PENDING,
    SCORED,
    FAILED,
    /** Candidate applied without selecting a resume — nothing to score against. */
    NO_RESUME
}
