package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * What a candidate is allowed to see of a CodingProblem — everything except hidden test cases.
 * No candidate-facing endpoint exists yet (that's Phase 6+), but this redaction is written and
 * tested NOW because "hidden test-case input/expected output/reference solutions/evaluator logic
 * must never reach a candidate-facing API" is the single most repeated security requirement in
 * the spec. Building and testing the redaction boundary before the endpoint that will use it
 * means the endpoint literally cannot forget to filter — it just returns this type.
 */
@Data
@Builder
public class CodingProblemCandidateView {
    private String problemStatement;
    private String inputFormat;
    private String outputFormat;
    private String constraints;
    private List<CodingExample> examples;
    private String explanation;
    private QuestionDifficulty difficulty;
    private List<String> tags;
    private ExecutionMode executionMode;
    private Map<String, String> starterCode;
    private List<String> allowedLanguages;
    /** Visible sample test cases ONLY, and as TestCaseCandidateView — not the raw TestCase, which
     * carries `marks` (internal per-case scoring weight, never shown to a candidate). */
    private List<TestCaseCandidateView> sampleTestCases;
    private Integer timeLimitMs;
    private Integer memoryLimitMb;

    public static CodingProblemCandidateView from(CodingProblem problem) {
        if (problem == null) {
            return null;
        }
        List<TestCaseCandidateView> visibleOnly = new ArrayList<>();
        for (TestCase tc : problem.getTestCases()) {
            if (!tc.isHidden()) {
                visibleOnly.add(TestCaseCandidateView.from(tc));
            }
        }
        return CodingProblemCandidateView.builder()
                .problemStatement(problem.getProblemStatement())
                .inputFormat(problem.getInputFormat())
                .outputFormat(problem.getOutputFormat())
                .constraints(problem.getConstraints())
                .examples(problem.getExamples())
                .explanation(problem.getExplanation())
                .difficulty(problem.getDifficulty())
                .tags(problem.getTags())
                .executionMode(problem.getExecutionMode())
                .starterCode(problem.getStarterCode())
                .allowedLanguages(problem.getAllowedLanguages())
                .sampleTestCases(visibleOnly)
                .timeLimitMs(problem.getTimeLimitMs())
                .memoryLimitMb(problem.getMemoryLimitMb())
                .build();
    }
}
