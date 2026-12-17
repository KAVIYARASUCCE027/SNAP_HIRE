package com.snaphirepro.interview.entity;

import lombok.Builder;
import lombok.Data;

import java.time.Instant;

@Data
@Builder
public class InterviewFeedback {
    private String feedbackId;
    private String reviewerId;
    private Integer rating;
    private String strengths;
    private String weaknesses;
    private String comments;
    private Recommendation recommendation;
    private Instant createdAt;
    private Instant updatedAt;
}
