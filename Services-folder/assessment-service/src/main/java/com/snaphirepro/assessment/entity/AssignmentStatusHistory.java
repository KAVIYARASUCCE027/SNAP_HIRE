package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

import java.time.Instant;

@Data
@Builder
public class AssignmentStatusHistory {
    private AssignmentStatus from;
    private AssignmentStatus to;
    private String changedBy;
    private Instant changedAt;
}
