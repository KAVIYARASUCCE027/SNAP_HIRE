package com.snaphirepro.application.entity;

import lombok.Builder;
import lombok.Data;

import java.time.Instant;

@Data
@Builder
public class ApplicationStatusHistory {
    private ApplicationStatus from;
    private ApplicationStatus to;
    private String changedBy; // JWT sub of the person who changed it (Recruiter/Candidate)
    private Instant changedAt;
}
