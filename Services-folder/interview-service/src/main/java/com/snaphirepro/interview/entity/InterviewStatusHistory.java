package com.snaphirepro.interview.entity;

import lombok.Builder;
import lombok.Data;

import java.time.Instant;

@Data
@Builder
public class InterviewStatusHistory {
    private InterviewStatus from;
    private InterviewStatus to;
    private String changedBy;
    private Instant changedAt;
}
