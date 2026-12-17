package com.snaphirepro.assessment.entity;

/** A template's own lifecycle — independent of any candidate's assignment/attempt against it.
 * Allowed transitions are enforced in AssessmentTemplateService, not here (this enum is a pure
 * value type; putting transition logic on it would scatter authorization-adjacent decisions
 * across the codebase instead of keeping them in one service). */
public enum AssessmentTemplateStatus {
    DRAFT,
    PUBLISHED,
    ARCHIVED
}
