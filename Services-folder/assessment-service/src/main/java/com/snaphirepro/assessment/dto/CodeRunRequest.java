package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

/** Code to run or submit for a coding/debugging question. */
@Data
public class CodeRunRequest {
    /** python, java, cpp or javascript. */
    @NotBlank
    private String language;
    @NotNull
    private String code;
    /** "Run" only: the candidate's own stdin, run alongside the sample cases. Ignored on submit. */
    private String customInput;
}
