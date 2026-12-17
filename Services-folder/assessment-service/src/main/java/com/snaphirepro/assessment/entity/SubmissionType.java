package com.snaphirepro.assessment.entity;

/** How an attempt came to an end — shown to the recruiter next to the result. */
public enum SubmissionType {
    /** The candidate pressed Submit. */
    CANDIDATE,
    /** The server-side deadline passed (see AttemptExpiryScheduler). */
    TIME_EXPIRED,
    /** Ended by the recruiter from the monitor, or automatically by proctoring. */
    TERMINATED
}
