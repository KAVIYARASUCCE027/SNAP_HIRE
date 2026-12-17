package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

import java.time.Instant;

@Data
@Builder
public class TemplateStatusHistory {
    private AssessmentTemplateStatus from;
    private AssessmentTemplateStatus to;
    private String changedBy;
    private Instant changedAt;
}
