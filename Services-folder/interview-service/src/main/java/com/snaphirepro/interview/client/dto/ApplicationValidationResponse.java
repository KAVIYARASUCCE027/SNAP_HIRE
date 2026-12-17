package com.snaphirepro.interview.client.dto;

import lombok.Data;

@Data
public class ApplicationValidationResponse {
    private String applicationId;
    private String jobId;
    private String candidateId;
    private String status;
    /** Only in the owning recruiter's view of the application; null otherwise. */
    private String jobTitle;
}
