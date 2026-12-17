package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

/** Candidate-safe view of a QuestionOption — deliberately has NO `correct` field at all, so the
 * answer key can never leak by a missed `if` somewhere; it's structurally absent from this type,
 * not just blanked at serialization time. */
@Data
@Builder
public class QuestionOptionCandidateView {
    private String optionId;
    private String text;
    private int order;

    public static QuestionOptionCandidateView from(QuestionOption option) {
        return QuestionOptionCandidateView.builder()
                .optionId(option.getOptionId())
                .text(option.getText())
                .order(option.getOrder())
                .build();
    }
}
