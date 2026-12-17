package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

@Data
public class CreateTemplateRequest {
    @NotBlank
    private String title;
    private String description;
    private String instructions;
    /** Optional — a template can be authored standalone and tied to a job later. */
    private String jobId;

    @Positive
    private Integer durationMinutes;
    private List<String> allowedLanguages = new ArrayList<>();

    private boolean randomizeQuestions;
    private boolean randomizeMcqOptions;

    @Min(1)
    private int defaultMaxAttempts = 1;
}
