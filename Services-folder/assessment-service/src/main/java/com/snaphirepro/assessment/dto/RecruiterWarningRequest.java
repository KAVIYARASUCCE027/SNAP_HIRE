package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class RecruiterWarningRequest {
    @NotBlank
    @Size(max = 300)
    private String message;
}
