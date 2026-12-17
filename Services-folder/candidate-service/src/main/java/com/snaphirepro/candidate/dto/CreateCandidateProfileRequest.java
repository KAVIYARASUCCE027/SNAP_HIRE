package com.snaphirepro.candidate.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

@Data
public class CreateCandidateProfileRequest {
    
    @Size(max = 100, message = "Headline must not exceed 100 characters")
    private String headline;
    
    @Size(max = 2000, message = "Professional summary must not exceed 2000 characters")
    private String professionalSummary;
    
    private List<CandidateProfileResponse.SkillDto> skills;
    private List<CandidateProfileResponse.EducationDto> education;
    private List<CandidateProfileResponse.ExperienceDto> experience;
    private List<CandidateProfileResponse.ProjectDto> projects;
    private List<CandidateProfileResponse.CertificationDto> certifications;
    
    private List<String> preferredLocations;
    
    @Min(value = 0, message = "Years of experience cannot be negative")
    @Max(value = 50, message = "Years of experience is too high")
    private Integer yearsOfExperience;
    
    private String portfolioUrl;
    private String githubUrl;
    private String linkedinUrl;
}
