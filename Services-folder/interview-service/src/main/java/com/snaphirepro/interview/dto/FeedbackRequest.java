package com.snaphirepro.interview.dto;

import com.snaphirepro.interview.entity.Recommendation;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class FeedbackRequest {

    @NotNull(message = "Rating is required")
    @Min(value = 1, message = "Rating must be at least 1")
    @Max(value = 5, message = "Rating must be at most 5")
    private Integer rating;

    private String strengths;
    private String weaknesses;
    private String comments;

    @NotNull(message = "Recommendation is required")
    private Recommendation recommendation;
}
