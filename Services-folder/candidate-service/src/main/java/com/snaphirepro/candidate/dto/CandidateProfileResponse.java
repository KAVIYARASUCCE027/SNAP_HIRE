package com.snaphirepro.candidate.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CandidateProfileResponse {
    private String candidateId;
    private String userId;
    private String headline;
    private String professionalSummary;
    
    private List<SkillDto> skills;
    private List<EducationDto> education;
    private List<ExperienceDto> experience;
    private List<ProjectDto> projects;
    private List<CertificationDto> certifications;
    
    private List<String> preferredLocations;
    private Integer yearsOfExperience;
    
    private String portfolioUrl;
    private String githubUrl;
    private String linkedinUrl;
    
    private Instant createdAt;
    private Instant updatedAt;
    
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SkillDto {
        private String name;
        private String level;
        private Integer years;
    }
    
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class EducationDto {
        private String institution;
        private String degree;
        private String fieldOfStudy;
        private Integer startYear;
        private Integer endYear;
        private String grade;
    }
    
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ExperienceDto {
        private String company;
        private String title;
        private String employmentType;
        private String startDate;
        private String endDate;
        private String description;
        private List<String> technologies;
    }
    
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ProjectDto {
        private String name;
        private String description;
        private List<String> technologies;
        private String projectUrl;
        private String githubUrl;
    }
    
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CertificationDto {
        private String name;
        private String issuingOrganization;
        private String issueDate;
        private String credentialId;
        private String credentialUrl;
    }
}
