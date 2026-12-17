package com.snaphirepro.application.client.dto;

import lombok.Data;

import java.time.Instant;

@Data
public class JobValidationResponse {
    private String jobId;
    private String recruiterId;
    private String status;
    private Instant applicationDeadline;

    // Descriptive fields, used to label applications in recruiter-facing lists
    private String title;
    private String companyName;
}
