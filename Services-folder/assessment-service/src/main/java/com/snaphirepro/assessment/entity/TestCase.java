package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

/**
 * Embedded within CodingProblem, never a top-level collection — a test case has no independent
 * lifecycle outside its problem. `hidden=true` test cases (input, expectedOutput, explanation)
 * must NEVER be serialized into any candidate-facing response — enforced by a dedicated DTO
 * (CodingProblemCandidateView, added in the question-authoring phase) that maps only the visible
 * subset, and covered by a test asserting hidden fields never round-trip through a candidate API.
 */
@Data
@Builder
public class TestCase {
    private String testCaseId;
    private boolean hidden;
    private String input;
    private String expectedOutput;
    /** Only meaningful for visible test cases — shown to the candidate as a worked example. */
    private String explanation;
    private double marks;
}
