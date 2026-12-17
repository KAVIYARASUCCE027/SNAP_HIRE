package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

/**
 * Candidate-safe view of a (visible) TestCase — deliberately has no `marks` field. Per-test-case
 * weighting is internal scoring configuration: even for a sample case a candidate is allowed to
 * see the input/output of, exposing exactly how many points it's worth relative to the total (and
 * therefore, by implication, how much weight sits on the hidden cases they can't see) is the kind
 * of internal scoring detail the spec asks to keep private. Found and fixed during the Phase 3
 * verification pass — the first version of this redaction path returned the raw TestCase entity
 * for sample cases, which included `marks`.
 */
@Data
@Builder
public class TestCaseCandidateView {
    private String testCaseId;
    private String input;
    private String expectedOutput;
    private String explanation;

    public static TestCaseCandidateView from(TestCase testCase) {
        return TestCaseCandidateView.builder()
                .testCaseId(testCase.getTestCaseId())
                .input(testCase.getInput())
                .expectedOutput(testCase.getExpectedOutput())
                .explanation(testCase.getExplanation())
                .build();
    }
}
