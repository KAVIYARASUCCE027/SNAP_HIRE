package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Embedded within an AssessmentQuestion of type CODING — a coding problem has no meaning or
 * lifecycle independent of the question that hosts it, so (like TestCase) this is not a top-level
 * collection. `testCases` mixes visible and hidden entries (see TestCase.hidden); the candidate-
 * facing view filters to `!hidden` at the DTO layer — never in a query the candidate could tamper
 * with, and never by trusting a client-supplied flag.
 */
@Data
@Builder
public class CodingProblem {
    private String problemStatement;
    private String inputFormat;
    private String outputFormat;
    private String constraints;
    @Builder.Default
    private List<CodingExample> examples = new ArrayList<>();
    private String explanation;

    private QuestionDifficulty difficulty;
    @Builder.Default
    private List<String> tags = new ArrayList<>();

    private ExecutionMode executionMode;
    /** Language identifier (see LanguageRuntime) -> starter code shown in the editor for that language. */
    @Builder.Default
    private Map<String, String> starterCode = new HashMap<>();
    /** Languages this specific problem allows, a subset of the template's own allowedLanguages. */
    @Builder.Default
    private List<String> allowedLanguages = new ArrayList<>();

    @Builder.Default
    private List<TestCase> testCases = new ArrayList<>();

    private Integer timeLimitMs;
    private Integer memoryLimitMb;
    private boolean partialScoringEnabled;
}
