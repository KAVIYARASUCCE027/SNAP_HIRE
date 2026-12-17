package com.snaphirepro.assessment.dto;

import lombok.Data;

/** `resultOrderMatters` is boxed (`Boolean`, not `boolean`) so a request that omits it merges as
 * "keep the existing setting" rather than silently resetting it to false — see
 * CodingProblemRequest's Javadoc for why every field here follows the same null-means-unchanged
 * convention. */
@Data
public class SqlProblemRequest {
    private String problemStatement;
    private String schemaScript;
    private String seedDataScript;
    private String expectedResultQuery;
    private Boolean resultOrderMatters;
    private Integer timeLimitMs;
}
