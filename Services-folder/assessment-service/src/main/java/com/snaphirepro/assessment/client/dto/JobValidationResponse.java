package com.snaphirepro.assessment.client.dto;

import lombok.Data;

/** Minimal read of a job-service Job — mirrors application-service's JobValidationResponse.
 * `recruiterId` is only ever populated by job-service for the owning recruiter or an ADMIN, so
 * its presence/absence doubles as the ownership signal, exactly as application-service already
 * relies on it. */
@Data
public class JobValidationResponse {
    private String jobId;
    private String recruiterId;
    private String title;
    private String companyName;
    private String status;
}
