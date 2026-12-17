package com.snaphirepro.assessment.entity;

import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * A coding/debugging answer judged against every test case of its question, hidden ones included.
 * Kept per question in AssessmentAttempt.codeEvaluations; it scores the question only while its
 * codeHash still matches the saved answer (CodeExecutionService#judgesAnswer), so editing the
 * code after a submission is never scored on the old result.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor(access = AccessLevel.PACKAGE)
public class CodeEvaluation {

    private String language;
    /** CodeExecutionService#codeHash of the language and code that were judged. */
    private String codeHash;
    private CodeVerdict verdict;
    private int passedCount;
    private int totalCount;
    private double passedWeight;
    private double totalWeight;
    /** The compiler's output when the code didn't compile. */
    private String compileOutput;
    @Builder.Default
    private List<TestCaseRunResult> results = new ArrayList<>();
    private Instant evaluatedAt;
    /**
     * False when the code could not be judged (the runner was unavailable or failed, or the answer's
     * language isn't allowed): such a question is left for manual review instead of scored 0.
     */
    private boolean complete;

    public boolean allPassed() {
        return complete && totalCount > 0 && passedCount == totalCount;
    }
}
