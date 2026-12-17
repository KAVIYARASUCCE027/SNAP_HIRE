package com.snaphirepro.candidate.entity;

import lombok.Builder;
import lombok.Data;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;

@Data
@Builder
@Document(collection = "candidates")
public class CandidateProfile {
    @Id
    private String id;
    
    @Indexed(unique = true)
    private String userId; // Authenticated user ID (stable identity)
    
    private String headline;
    private String professionalSummary;
    
    private List<Skill> skills;
    private List<Education> education;
    private List<Experience> experience;
    private List<Project> projects;
    private List<Certification> certifications;
    
    private List<String> preferredLocations;
    private Integer yearsOfExperience;
    
    private String portfolioUrl;
    private String githubUrl;
    private String linkedinUrl;
    
    @CreatedDate
    private Instant createdAt;
    
    @LastModifiedDate
    private Instant updatedAt;
    
    @Data
    @Builder
    public static class Skill {
        private String name;
        private String level; // e.g., BEGINNER, INTERMEDIATE, EXPERT
        private Integer years;
    }
    
    @Data
    @Builder
    public static class Education {
        private String institution;
        private String degree;
        private String fieldOfStudy;
        private Integer startYear;
        private Integer endYear;
        private String grade;
    }
    
    @Data
    @Builder
    public static class Experience {
        private String company;
        private String title;
        private String employmentType; // FULL_TIME, CONTRACT, INTERNSHIP
        private String startDate; // ISO format or YYYY-MM
        private String endDate;
        private String description;
        private List<String> technologies;
    }
    
    @Data
    @Builder
    public static class Project {
        private String name;
        private String description;
        private List<String> technologies;
        private String projectUrl;
        private String githubUrl;
    }
    
    @Data
    @Builder
    public static class Certification {
        private String name;
        private String issuingOrganization;
        private String issueDate;
        private String credentialId;
        private String credentialUrl;
    }
}
