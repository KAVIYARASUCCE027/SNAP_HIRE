package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.Instant;

@Data
public class AssignAssessmentRequest {
    @NotBlank
    private String templateId;

    @NotBlank
    private String applicationId;

    @NotNull
    private Instant scheduledStart;

    @NotNull
    private Instant expiryTime;

    /** Optional — falls back to the template's own defaultMaxAttempts when omitted. */
    @Min(1)
    private Integer maxAttempts;
}
