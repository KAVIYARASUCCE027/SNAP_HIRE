package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

@Data
public class SaveAnswerRequest {
    /** Used as a MongoDB field name (answers.questionId) — restricted to the UUID alphabet so a
     * crafted id can never inject a nested path or an operator. */
    @NotBlank
    @Pattern(regexp = "^[A-Za-z0-9-]{1,64}$")
    private String questionId;

    @Size(max = 50)
    private List<@Size(max = 64) String> selectedOptionIds;

    @Size(max = 20000)
    private String textAnswer;

    @Size(max = 50000)
    private String code;

    @Size(max = 40)
    private String language;
}
