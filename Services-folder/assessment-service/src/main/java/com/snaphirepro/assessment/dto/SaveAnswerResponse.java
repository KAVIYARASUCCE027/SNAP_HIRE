package com.snaphirepro.assessment.dto;

import lombok.Builder;
import lombok.Data;

import java.time.Instant;

@Data
@Builder
public class SaveAnswerResponse {
    private String questionId;
    private Instant savedAt;
    private long remainingSeconds;
}
