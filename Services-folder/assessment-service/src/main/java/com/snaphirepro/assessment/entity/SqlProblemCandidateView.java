package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

/** Candidate-safe view of a SqlProblem — strips `expectedResultQuery`, the answer key. Schema and
 * seed scripts stay visible: the candidate genuinely needs to know the table structure and sample
 * data to write a query against it (see CodingProblemCandidateView's Javadoc for why this
 * redaction exists before any endpoint uses it). */
@Data
@Builder
public class SqlProblemCandidateView {
    private String problemStatement;
    private String schemaScript;
    private String seedDataScript;
    private Integer timeLimitMs;

    public static SqlProblemCandidateView from(SqlProblem problem) {
        if (problem == null) {
            return null;
        }
        return SqlProblemCandidateView.builder()
                .problemStatement(problem.getProblemStatement())
                .schemaScript(problem.getSchemaScript())
                .seedDataScript(problem.getSeedDataScript())
                .timeLimitMs(problem.getTimeLimitMs())
                .build();
    }
}
