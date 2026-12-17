package com.snaphirepro.assessment.entity;

/**
 * The judge's verdict on one test case. A whole run takes the verdict of its first failing case,
 * or ACCEPTED when every case passed, the way LeetCode reports a submission.
 */
public enum CodeVerdict {
    ACCEPTED,
    WRONG_ANSWER,
    TIME_LIMIT_EXCEEDED,
    MEMORY_LIMIT_EXCEEDED,
    OUTPUT_LIMIT_EXCEEDED,
    RUNTIME_ERROR,
    COMPILATION_ERROR,
    /** The sandbox itself failed. Not the candidate's doing, so the question goes to manual review. */
    INTERNAL_ERROR
}
