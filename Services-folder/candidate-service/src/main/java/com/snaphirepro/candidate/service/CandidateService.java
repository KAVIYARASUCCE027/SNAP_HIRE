package com.snaphirepro.candidate.service;

import com.snaphirepro.candidate.dto.CandidateProfileResponse;
import com.snaphirepro.candidate.dto.CreateCandidateProfileRequest;
import com.snaphirepro.candidate.dto.ProfileCompletenessResponse;
import com.snaphirepro.candidate.entity.CandidateProfile;
import com.snaphirepro.candidate.exception.DuplicateResourceException;
import com.snaphirepro.candidate.exception.ResourceNotFoundException;
import com.snaphirepro.candidate.repository.CandidateRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class CandidateService {

    private final CandidateRepository candidateRepository;

    public CandidateProfileResponse getProfile(String userId) {
        CandidateProfile profile = candidateRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("Candidate profile not found"));
        return mapToResponse(profile);
    }

    public CandidateProfileResponse createProfile(String userId, CreateCandidateProfileRequest request) {
        log.info("Creating profile for user: {}", userId);
        if (candidateRepository.existsByUserId(userId)) {
            throw new DuplicateResourceException("Candidate profile already exists for this user");
        }
        
        CandidateProfile profile = CandidateProfile.builder()
                .userId(userId)
                .createdAt(Instant.now())
                .build();
                
        updateProfileFields(profile, request);

        try {
            profile = candidateRepository.save(profile);
            return mapToResponse(profile);
        } catch (DuplicateKeyException e) {
            log.error("Duplicate key exception while creating candidate profile for user: {}", userId, e);
            throw new DuplicateResourceException("Candidate profile already exists for this user");
        }
    }

    public CandidateProfileResponse updateProfile(String userId, CreateCandidateProfileRequest request) {
        log.info("Updating profile for user: {}", userId);
        CandidateProfile profile = candidateRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("Candidate profile not found"));
                
        updateProfileFields(profile, request);
        profile = candidateRepository.save(profile);
        return mapToResponse(profile);
    }

    public ProfileCompletenessResponse calculateCompleteness(String userId) {
        CandidateProfile profile = candidateRepository.findByUserId(userId)
                .orElseThrow(() -> new ResourceNotFoundException("Candidate profile not found"));
                
        int percentage = 0;
        List<String> missingSections = new ArrayList<>();
        
        // Basic profile (20%)
        if (profile.getHeadline() != null && !profile.getHeadline().isBlank() && 
            profile.getProfessionalSummary() != null && !profile.getProfessionalSummary().isBlank()) {
            percentage += 20;
        } else {
            missingSections.add("Basic profile (Headline/Summary)");
        }
        
        // Skills (20%)
        if (profile.getSkills() != null && !profile.getSkills().isEmpty()) {
            percentage += 20;
        } else {
            missingSections.add("Skills");
        }
        
        // Education (15%)
        if (profile.getEducation() != null && !profile.getEducation().isEmpty()) {
            percentage += 15;
        } else {
            missingSections.add("Education");
        }
        
        // Experience (20%)
        if (profile.getExperience() != null && !profile.getExperience().isEmpty()) {
            percentage += 20;
        } else {
            missingSections.add("Experience");
        }
        
        // Projects (10%)
        if (profile.getProjects() != null && !profile.getProjects().isEmpty()) {
            percentage += 10;
        } else {
            missingSections.add("Projects");
        }
        
        // Links (5%)
        if ((profile.getLinkedinUrl() != null && !profile.getLinkedinUrl().isBlank()) || 
            (profile.getGithubUrl() != null && !profile.getGithubUrl().isBlank()) ||
            (profile.getPortfolioUrl() != null && !profile.getPortfolioUrl().isBlank())) {
            percentage += 5;
        } else {
            missingSections.add("Links (LinkedIn/GitHub/Portfolio)");
        }
        
        // Resume (10%) - Assume missing for now until Resume Service integration
        missingSections.add("Resume");

        return ProfileCompletenessResponse.builder()
                .percentage(percentage)
                .missingSections(missingSections)
                .build();
    }

    private void updateProfileFields(CandidateProfile profile, CreateCandidateProfileRequest request) {
        if (request.getHeadline() != null) profile.setHeadline(request.getHeadline());
        if (request.getProfessionalSummary() != null) profile.setProfessionalSummary(request.getProfessionalSummary());
        if (request.getYearsOfExperience() != null) profile.setYearsOfExperience(request.getYearsOfExperience());
        if (request.getPortfolioUrl() != null) profile.setPortfolioUrl(request.getPortfolioUrl());
        if (request.getGithubUrl() != null) profile.setGithubUrl(request.getGithubUrl());
        if (request.getLinkedinUrl() != null) profile.setLinkedinUrl(request.getLinkedinUrl());
        if (request.getPreferredLocations() != null) profile.setPreferredLocations(request.getPreferredLocations());
        
        if (request.getSkills() != null) {
            profile.setSkills(request.getSkills().stream()
                    .map(dto -> CandidateProfile.Skill.builder()
                            .name(dto.getName())
                            .level(dto.getLevel())
                            .years(dto.getYears())
                            .build())
                    .collect(Collectors.toList()));
        }
        
        if (request.getEducation() != null) {
            profile.setEducation(request.getEducation().stream()
                    .map(dto -> CandidateProfile.Education.builder()
                            .institution(dto.getInstitution())
                            .degree(dto.getDegree())
                            .fieldOfStudy(dto.getFieldOfStudy())
                            .startYear(dto.getStartYear())
                            .endYear(dto.getEndYear())
                            .grade(dto.getGrade())
                            .build())
                    .collect(Collectors.toList()));
        }
        
        if (request.getExperience() != null) {
            profile.setExperience(request.getExperience().stream()
                    .map(dto -> CandidateProfile.Experience.builder()
                            .company(dto.getCompany())
                            .title(dto.getTitle())
                            .employmentType(dto.getEmploymentType())
                            .startDate(dto.getStartDate())
                            .endDate(dto.getEndDate())
                            .description(dto.getDescription())
                            .technologies(dto.getTechnologies())
                            .build())
                    .collect(Collectors.toList()));
        }
        
        if (request.getProjects() != null) {
            profile.setProjects(request.getProjects().stream()
                    .map(dto -> CandidateProfile.Project.builder()
                            .name(dto.getName())
                            .description(dto.getDescription())
                            .technologies(dto.getTechnologies())
                            .projectUrl(dto.getProjectUrl())
                            .githubUrl(dto.getGithubUrl())
                            .build())
                    .collect(Collectors.toList()));
        }
        
        if (request.getCertifications() != null) {
            profile.setCertifications(request.getCertifications().stream()
                    .map(dto -> CandidateProfile.Certification.builder()
                            .name(dto.getName())
                            .issuingOrganization(dto.getIssuingOrganization())
                            .issueDate(dto.getIssueDate())
                            .credentialId(dto.getCredentialId())
                            .credentialUrl(dto.getCredentialUrl())
                            .build())
                    .collect(Collectors.toList()));
        }
        
        profile.setUpdatedAt(Instant.now());
    }

    private CandidateProfileResponse mapToResponse(CandidateProfile profile) {
        CandidateProfileResponse.CandidateProfileResponseBuilder builder = CandidateProfileResponse.builder()
                .candidateId(profile.getId())
                .userId(profile.getUserId())
                .headline(profile.getHeadline())
                .professionalSummary(profile.getProfessionalSummary())
                .preferredLocations(profile.getPreferredLocations())
                .yearsOfExperience(profile.getYearsOfExperience())
                .portfolioUrl(profile.getPortfolioUrl())
                .githubUrl(profile.getGithubUrl())
                .linkedinUrl(profile.getLinkedinUrl())
                .createdAt(profile.getCreatedAt())
                .updatedAt(profile.getUpdatedAt());
                
        if (profile.getSkills() != null) {
            builder.skills(profile.getSkills().stream()
                    .map(s -> CandidateProfileResponse.SkillDto.builder()
                            .name(s.getName())
                            .level(s.getLevel())
                            .years(s.getYears())
                            .build())
                    .collect(Collectors.toList()));
        }
        
        if (profile.getEducation() != null) {
            builder.education(profile.getEducation().stream()
                    .map(e -> CandidateProfileResponse.EducationDto.builder()
                            .institution(e.getInstitution())
                            .degree(e.getDegree())
                            .fieldOfStudy(e.getFieldOfStudy())
                            .startYear(e.getStartYear())
                            .endYear(e.getEndYear())
                            .grade(e.getGrade())
                            .build())
                    .collect(Collectors.toList()));
        }
        
        if (profile.getExperience() != null) {
            builder.experience(profile.getExperience().stream()
                    .map(e -> CandidateProfileResponse.ExperienceDto.builder()
                            .company(e.getCompany())
                            .title(e.getTitle())
                            .employmentType(e.getEmploymentType())
                            .startDate(e.getStartDate())
                            .endDate(e.getEndDate())
                            .description(e.getDescription())
                            .technologies(e.getTechnologies())
                            .build())
                    .collect(Collectors.toList()));
        }
        
        if (profile.getProjects() != null) {
            builder.projects(profile.getProjects().stream()
                    .map(p -> CandidateProfileResponse.ProjectDto.builder()
                            .name(p.getName())
                            .description(p.getDescription())
                            .technologies(p.getTechnologies())
                            .projectUrl(p.getProjectUrl())
                            .githubUrl(p.getGithubUrl())
                            .build())
                    .collect(Collectors.toList()));
        }
        
        if (profile.getCertifications() != null) {
            builder.certifications(profile.getCertifications().stream()
                    .map(c -> CandidateProfileResponse.CertificationDto.builder()
                            .name(c.getName())
                            .issuingOrganization(c.getIssuingOrganization())
                            .issueDate(c.getIssueDate())
                            .credentialId(c.getCredentialId())
                            .credentialUrl(c.getCredentialUrl())
                            .build())
                    .collect(Collectors.toList()));
        }

        return builder.build();
    }
}
