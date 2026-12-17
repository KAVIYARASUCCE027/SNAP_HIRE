package com.snaphirepro.assessment.entity;

import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * One test case's outcome in a code run. Stored inside CodeEvaluation (and so in the attempt) and
 * returned by the run/submit endpoints. Inputs and outputs are truncated to a few thousand
 * characters: enough to see what went wrong without bloating the attempt document.
 *
 * Every class read back by MongoDB or Jackson here needs the no-args constructor; the all-args
 * one stays package-private, for the builder only.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor(access = AccessLevel.PACKAGE)
public class TestCaseRunResult {

    /** Null for a run of the candidate's own custom input. */
    private String testCaseId;
    private boolean hidden;
    private CodeVerdict verdict;
    /** Output matched. Always false for custom input, which has no expected output. */
    private boolean passed;
    private String input;
    private String expectedOutput;
    private String actualOutput;
    /** stderr, compiler errors, or why the run was stopped. */
    private String errorOutput;
    private Long timeMs;
    private Long memoryKb;
    /** This case's share of the question's marks when partial credit is on. */
    private double weight;

    /** What a candidate may see of a hidden case: whether it passed and how fast, not what it was. */
    public TestCaseRunResult redactedForCandidate() {
        if (!hidden) {
            return this;
        }
        return TestCaseRunResult.builder()
                .testCaseId(testCaseId)
                .hidden(true)
                .verdict(verdict)
                .passed(passed)
                .timeMs(timeMs)
                .memoryKb(memoryKb)
                .weight(weight)
                .build();
    }
}
