package com.snaphirepro.application.dto;

import com.snaphirepro.application.entity.ApplicationSource;
import com.snaphirepro.application.entity.ApplicationStatus;
import com.snaphirepro.application.entity.ApplicationStatusHistory;
import com.snaphirepro.application.entity.AtsStatus;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;

@Data
@Builder
public class ApplicationResponse {
    private String applicationId;
    private String jobId;
    
    // Only exposed if requester is recruiter/admin, typically omitted for candidate if they already know their ID
    private String candidateId; 
    
    private String resumeId;
    private ApplicationStatus status;

    // Recruiter/admin only: who applied and what they applied to, resolved from user-service
    // and job-service so the applicant list does not need a lookup per row.
    private String candidateName;
    private String candidateEmail;
    private String candidatePhone;
    private String candidateLocation;
    private String candidateProfileImageUrl;
    private String jobTitle;
    private String companyName;

    // ATS screening result — recruiter/admin only, same visibility as the fields above.
    // Never gates the `status` transitions above; see AtsStatus's doc comment.
    private AtsStatus atsStatus;
    private Integer atsScore;
    private String atsCategory;
    private Instant atsScoredAt;

    private String coverLetter;
    private ApplicationSource source;
    
    // Only exposed for recruiters/admins
    private List<ApplicationStatusHistory> statusHistory;
    
    private Instant createdAt;
    private Instant updatedAt;
    private Instant submittedAt;
    private Instant withdrawnAt;
    private Instant rejectedAt;
    private Instant shortlistedAt;
}
