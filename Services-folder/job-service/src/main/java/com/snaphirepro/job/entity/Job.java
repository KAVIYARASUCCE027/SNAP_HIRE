package com.snaphirepro.job.entity;

import lombok.Builder;
import lombok.Data;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;

@Data
@Builder
@Document(collection = "jobs")
@CompoundIndexes({
    @CompoundIndex(name = "status_publishedAt_idx", def = "{'status': 1, 'publishedAt': -1}"),
    @CompoundIndex(name = "search_idx", def = "{'title': 'text', 'companyName': 'text'}")
})
public class Job {
    
    @Id
    private String id;
    
    @Indexed(unique = true)
    private String jobId; // UUID or String reference
    
    @Indexed
    private String recruiterId; // JWT sub of the creator
    
    private String title;
    private String description;
    private String companyName;
    
    private EmploymentType employmentType;
    private WorkMode workMode;
    private String location; // Simplified string for Phase 7
    
    private Integer experienceMin;
    private Integer experienceMax;
    
    private Integer salaryMin;
    private Integer salaryMax;
    private String currency; // e.g. USD, INR
    
    private List<String> skills; // Required skills — kept as the original field name for backward compatibility
    private List<String> preferredSkills; // Nice-to-have skills, scored lower by the ATS engine than required
    private List<String> responsibilities;
    private List<String> qualifications;

    // Deterministically derived from `qualifications` by QualificationExtractor at create/update
    // time (never recruiter-entered directly) — feeds the ATS engine's education-match scoring.
    private List<String> requiredDegrees;
    private List<String> requiredBranches;
    
    @Indexed
    private JobStatus status;
    
    private Instant applicationDeadline;
    
    @CreatedDate
    private Instant createdAt;
    
    @LastModifiedDate
    private Instant updatedAt;
    
    private Instant publishedAt;
    private Instant closedAt;
}
