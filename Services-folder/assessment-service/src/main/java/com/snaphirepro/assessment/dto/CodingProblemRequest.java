package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.CodingExample;
import com.snaphirepro.assessment.entity.ExecutionMode;
import com.snaphirepro.assessment.entity.QuestionDifficulty;
import lombok.Data;

import java.util.List;
import java.util.Map;

/**
 * Test cases are deliberately NOT part of this payload — they're added/edited/removed one at a
 * time through the dedicated test-case endpoints (see AssessmentTemplateController), matching the
 * spec listing "Creating coding questions" and "Adding sample/hidden test cases" as separate
 * recruiter actions; AssessmentTemplateService#buildQuestion always carries the existing
 * question's test cases forward regardless of what (if anything) is in this payload.
 *
 * Every field here has no initializer (defaults to null when omitted from JSON) and
 * `partialScoringEnabled` is boxed (`Boolean`, not `boolean`) for the same reason as
 * QuestionRequest's `marks`: null means "the recruiter didn't touch this field, keep the existing
 * value", which would be impossible to express with an auto-initialized empty list/map or a
 * primitive that can't be null.
 */
@Data
public class CodingProblemRequest {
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
    private Integer timeLimitMs;
    private Integer memoryLimitMb;
    private Boolean partialScoringEnabled;
}
