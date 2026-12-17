package com.snaphirepro.recruiter.service;

import com.snaphirepro.recruiter.dto.CreateRecruiterProfileRequest;
import com.snaphirepro.recruiter.dto.RecruiterProfileResponse;
import com.snaphirepro.recruiter.entity.RecruiterProfile;
import com.snaphirepro.recruiter.exception.ResourceNotFoundException;
import com.snaphirepro.recruiter.repository.RecruiterRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;

@Slf4j
@Service
@RequiredArgsConstructor
public class RecruiterService {

    private final RecruiterRepository recruiterRepository;

    public RecruiterProfileResponse getProfile(String authUserId) {
        log.info("Fetching recruiter profile for user: {}", authUserId);

        RecruiterProfile profile = recruiterRepository.findByAuthUserId(authUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Recruiter profile not found"));

        return mapToResponse(profile);
    }

    public RecruiterProfileResponse updateProfile(String authUserId, CreateRecruiterProfileRequest request) {
        log.info("Updating recruiter profile for user: {}", authUserId);

        RecruiterProfile profile = recruiterRepository.findByAuthUserId(authUserId)
                .orElseGet(() -> createInitialProfile(authUserId));

        // Personal
        if (request.getFirstName() != null) profile.setFirstName(request.getFirstName());
        if (request.getLastName() != null) profile.setLastName(request.getLastName());
        if (request.getEmail() != null) profile.setEmail(request.getEmail());
        if (request.getPhone() != null) profile.setPhone(request.getPhone());
        if (request.getDesignation() != null) profile.setDesignation(request.getDesignation());
        if (request.getProfileImageUrl() != null) profile.setProfileImageUrl(request.getProfileImageUrl());
        if (request.getLinkedinUrl() != null) profile.setLinkedinUrl(request.getLinkedinUrl());

        // Company
        if (request.getCompanyName() != null) profile.setCompanyName(request.getCompanyName());
        if (request.getCompanySize() != null) profile.setCompanySize(request.getCompanySize());
        if (request.getCompanyWebsite() != null) profile.setCompanyWebsite(request.getCompanyWebsite());
        if (request.getCompanyLogoUrl() != null) profile.setCompanyLogoUrl(request.getCompanyLogoUrl());
        if (request.getCompanyLocation() != null) profile.setCompanyLocation(request.getCompanyLocation());
        if (request.getCompanyDescription() != null) profile.setCompanyDescription(request.getCompanyDescription());
        if (request.getIndustry() != null) profile.setIndustry(request.getIndustry());

        profile.setUpdatedAt(Instant.now());

        profile = recruiterRepository.save(profile);
        return mapToResponse(profile);
    }

    private RecruiterProfile createInitialProfile(String authUserId) {
        return RecruiterProfile.builder()
                .authUserId(authUserId)
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();
    }

    private RecruiterProfileResponse mapToResponse(RecruiterProfile profile) {
        return RecruiterProfileResponse.builder()
                .id(profile.getId())
                .authUserId(profile.getAuthUserId())
                .firstName(profile.getFirstName())
                .lastName(profile.getLastName())
                .email(profile.getEmail())
                .phone(profile.getPhone())
                .designation(profile.getDesignation())
                .profileImageUrl(profile.getProfileImageUrl())
                .linkedinUrl(profile.getLinkedinUrl())
                .companyName(profile.getCompanyName())
                .companySize(profile.getCompanySize())
                .companyWebsite(profile.getCompanyWebsite())
                .companyLogoUrl(profile.getCompanyLogoUrl())
                .companyLocation(profile.getCompanyLocation())
                .companyDescription(profile.getCompanyDescription())
                .industry(profile.getIndustry())
                .createdAt(profile.getCreatedAt())
                .updatedAt(profile.getUpdatedAt())
                .build();
    }
}
