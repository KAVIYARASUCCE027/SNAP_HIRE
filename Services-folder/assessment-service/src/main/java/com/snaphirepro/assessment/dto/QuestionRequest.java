package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.QuestionDifficulty;
import com.snaphirepro.assessment.entity.QuestionType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.Data;

import java.util.List;

/**
 * One payload shape for all six question types — only the fields relevant to `type` are read by
 * AssessmentTemplateService (see its `buildQuestion`); the rest are ignored, not validated as
 * "must be absent", since a builder UI may keep unused fields around while a recruiter is still
 * deciding on a question type. Structural completeness (e.g. "SINGLE_CHOICE needs exactly one
 * correct option") is checked only at publish time, not here — DRAFT state is allowed to be
 * incomplete by design.
 *
 * `marks`/`negativeMarks` are boxed (`Double`, not `double`) and every list/nested field here
 * deliberately has NO field initializer, so all of them default to `null` — not an empty
 * collection or zero — when omitted from a JSON body. That's what lets
 * AssessmentTemplateService#buildQuestion tell "the recruiter didn't touch this field" (null:
 * preserve whatever the question already had) apart from "the recruiter explicitly cleared it"
 * (present but empty/zero: apply that). A field that auto-initialized to an empty list would make
 * that distinction impossible and silently wipe existing data on any partial update — found as a
 * real gap during the Phase 3 verification pass.
 */
@Data
public class QuestionRequest {
    @NotNull
    private QuestionType type;

    @NotBlank
    private String title;
    private String description;

    @PositiveOrZero
    private Double marks;
    private Double negativeMarks;
    private QuestionDifficulty difficulty;
    private List<String> tags;

    /** CODING and DEBUGGING both use this. */
    private CodingProblemRequest codingProblem;
    /** SQL only. */
    private SqlProblemRequest sqlProblem;
    /** SINGLE_CHOICE / MULTIPLE_SELECT only. */
    private List<QuestionOptionRequest> options;
    /** DESCRIPTIVE only — recruiter-only grading notes, never shown to the candidate. */
    private String gradingGuidance;
}
