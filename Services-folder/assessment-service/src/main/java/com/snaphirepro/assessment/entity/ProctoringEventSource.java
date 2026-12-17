package com.snaphirepro.assessment.entity;

public enum ProctoringEventSource {
    /** proctoring-service's webcam frame analysis. */
    AI,
    /** Reported by the candidate's exam page — informative, but a determined candidate can suppress
     * these, unlike AI events, which are derived server-side from the frames themselves. */
    BROWSER,
    RECRUITER,
    SYSTEM
}
