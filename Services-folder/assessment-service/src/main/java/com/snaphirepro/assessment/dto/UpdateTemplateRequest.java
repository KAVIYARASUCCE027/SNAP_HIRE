package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import lombok.Data;

import java.util.List;

/** Metadata-only edit — sections/questions go through their own dedicated endpoints. Rejected
 * entirely once the template has any assignment against it (see
 * AssessmentTemplateService#assertMutable) — "cannot be silently changed" applies to metadata
 * (duration, languages, attempts) exactly as much as to question content. */
@Data
public class UpdateTemplateRequest {
    @NotBlank
    private String title;
    private String description;
    private String instructions;
    private String jobId;

    @Positive
    private Integer durationMinutes;
    private List<String> allowedLanguages;

    private boolean randomizeQuestions;
    private boolean randomizeMcqOptions;

    @Min(1)
    private int defaultMaxAttempts;
}
