package com.snaphirepro.assessment.entity;

public enum QuestionOutcome {
    CORRECT,
    /** Code that passed some, not all, test cases with partial credit on: it earns part of the marks. */
    PARTIALLY_CORRECT,
    INCORRECT,
    UNANSWERED,
    /** SQL and descriptive answers, and code the runner could not judge: graded by the recruiter. */
    PENDING_REVIEW
}
