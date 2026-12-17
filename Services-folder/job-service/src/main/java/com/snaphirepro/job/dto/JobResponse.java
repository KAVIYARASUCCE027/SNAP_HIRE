package com.snaphirepro.job.dto;

import com.snaphirepro.job.entity.EmploymentType;
import com.snaphirepro.job.entity.JobStatus;
import com.snaphirepro.job.entity.WorkMode;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;

@Data
@Builder
public class JobResponse {
    private String jobId;
    private String recruiterId; // May be null if filtered out for public response
    private String title;
    private String description;
    private String companyName;
    
    private EmploymentType employmentType;
    private WorkMode workMode;
    private String location;
    
    private Integer experienceMin;
    private Integer experienceMax;
    
    private Integer salaryMin;
    private Integer salaryMax;
    private String currency;
    
    private List<String> skills;
    private List<String> preferredSkills;
    private List<String> responsibilities;
    private List<String> qualifications;
    private List<String> requiredDegrees;
    private List<String> requiredBranches;
    
    private JobStatus status;
    private Instant applicationDeadline;
    
    private Instant createdAt;
    private Instant updatedAt;
    private Instant publishedAt;
    private Instant closedAt;
}
