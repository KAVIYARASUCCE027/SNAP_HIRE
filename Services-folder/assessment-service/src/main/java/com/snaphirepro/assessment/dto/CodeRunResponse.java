package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.CodeEvaluation;
import com.snaphirepro.assessment.entity.CodeVerdict;
import com.snaphirepro.assessment.entity.TestCaseRunResult;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;

/**
 * The result of a candidate's "Run" (sample cases only, nothing stored) or "Submit" (every case,
 * stored as the question's evaluation). Hidden cases are redacted: a candidate sees whether each
 * passed, never its input or output.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor(access = AccessLevel.PACKAGE)
public class CodeRunResponse {
    private String questionId;
    private String language;
    /** The first failing case's verdict, or ACCEPTED. Null when nothing could be judged. */
    private CodeVerdict verdict;
    private int passedCount;
    private int totalCount;
    private String compileOutput;
    private List<TestCaseRunResult> results;
    /** "Run" only: the candidate's custom input, its output, and any error. */
    private TestCaseRunResult customResult;
    /** Submissions only. */
    private Instant evaluatedAt;
    /** Submissions: false when the code could not be judged yet; it is judged again when the attempt ends. */
    private boolean complete;
    /** Stored submissions: whether it judged the code currently saved for the question. */
    private Boolean current;

    public static CodeRunResponse forCandidate(String questionId, CodeEvaluation evaluation, Boolean current) {
        return CodeRunResponse.builder()
                .questionId(questionId)
                .language(evaluation.getLanguage())
                .verdict(evaluation.getVerdict())
                .passedCount(evaluation.getPassedCount())
                .totalCount(evaluation.getTotalCount())
                .compileOutput(evaluation.getCompileOutput())
                .results(evaluation.getResults() != null
                        ? evaluation.getResults().stream().map(TestCaseRunResult::redactedForCandidate).toList()
                        : List.of())
                .evaluatedAt(evaluation.getEvaluatedAt())
                .complete(evaluation.isComplete())
                .current(current)
                .build();
    }
}
