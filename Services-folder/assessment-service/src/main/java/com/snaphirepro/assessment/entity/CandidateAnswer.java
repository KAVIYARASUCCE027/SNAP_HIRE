package com.snaphirepro.assessment.entity;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Embedded in AssessmentAttempt.answers. Which field is meaningful depends on the question type:
 *  - SINGLE_CHOICE / MULTIPLE_SELECT -> selectedOptionIds
 *  - CODING / DEBUGGING              -> code + language
 *  - SQL                             -> code (the query)
 *  - DESCRIPTIVE                     -> textAnswer
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CandidateAnswer {
    @Builder.Default
    private List<String> selectedOptionIds = new ArrayList<>();
    private String textAnswer;
    private String code;
    private String language;
    private Instant savedAt;

    public boolean isAnswered(QuestionType type) {
        return switch (type) {
            case SINGLE_CHOICE, MULTIPLE_SELECT -> selectedOptionIds != null && !selectedOptionIds.isEmpty();
            case CODING, DEBUGGING, SQL -> code != null && !code.isBlank();
            case DESCRIPTIVE -> textAnswer != null && !textAnswer.isBlank();
        };
    }
}
