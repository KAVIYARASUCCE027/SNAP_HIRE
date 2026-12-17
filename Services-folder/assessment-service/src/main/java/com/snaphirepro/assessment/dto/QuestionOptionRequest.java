package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class QuestionOptionRequest {
    /** Present when editing an existing option (keeps its identity/order stable); null/blank for
     * a brand-new option, which gets a server-generated id. */
    private String optionId;
    @NotBlank
    private String text;
    private boolean correct;
}
