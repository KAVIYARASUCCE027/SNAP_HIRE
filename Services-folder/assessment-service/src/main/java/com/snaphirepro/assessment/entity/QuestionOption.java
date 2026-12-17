package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

/**
 * Embedded within an AssessmentQuestion of type SINGLE_CHOICE/MULTIPLE_SELECT. `correct` must
 * never be serialized into a candidate-facing response for a question they haven't submitted yet
 * — same "never leak the answer key" rule as TestCase.hidden, enforced at the DTO layer.
 */
@Data
@Builder
public class QuestionOption {
    private String optionId;
    private String text;
    private boolean correct;
    /** Display order — independent of storage order so "randomize MCQ options" can reshuffle
     * per-candidate without mutating the template itself. */
    private int order;
}
