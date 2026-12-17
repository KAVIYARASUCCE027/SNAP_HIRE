package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

/**
 * Embedded within an AssessmentQuestion of type SQL. `schemaScript`/`seedDataScript` provision a
 * disposable per-attempt database (see the execution-worker's SQL runner, Phase 9) — the
 * candidate's query runs there, never against any application database. `expectedResultQuery` is
 * run against the same seeded dataset to produce the reference result set at evaluation time
 * (rather than hand-authoring an expected table), so it stays correct if the seed data changes.
 */
@Data
@Builder
public class SqlProblem {
    private String problemStatement;
    private String schemaScript;
    private String seedDataScript;
    private String expectedResultQuery;
    /** Whether row order in the candidate's result set must match the expected result exactly, or
     * only the row *set* needs to match (most schema-design questions don't care about order). */
    private boolean resultOrderMatters;
    private Integer timeLimitMs;
}
