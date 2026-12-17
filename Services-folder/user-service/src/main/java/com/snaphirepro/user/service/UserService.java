package com.snaphirepro.user.service;

import com.snaphirepro.user.dto.UpdateUserProfileRequest;
import com.snaphirepro.user.dto.UserProfileResponse;
import com.snaphirepro.user.dto.UserSummaryResponse;
import com.snaphirepro.user.entity.UserProfile;
import com.snaphirepro.user.exception.DuplicateResourceException;
import com.snaphirepro.user.exception.ResourceNotFoundException;
import com.snaphirepro.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

import java.time.Instant;

@Slf4j
@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;

    public UserProfileResponse getProfile(String authUserId) {
        log.info("Fetching profile for user: {}", authUserId);
        
        UserProfile profile = userRepository.findByAuthUserId(authUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User profile not found"));
                
        return mapToResponse(profile);
    }

    /**
     * Identity-only view of another user, used by recruiters to put a name and contact
     * details against an application. Never exposes bio or audit metadata.
     */
    public UserSummaryResponse getSummary(String authUserId) {
        UserProfile profile = userRepository.findByAuthUserId(authUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User profile not found"));

        return UserSummaryResponse.builder()
                .authUserId(profile.getAuthUserId())
                .firstName(profile.getFirstName())
                .lastName(profile.getLastName())
                .email(profile.getEmail())
                .phone(profile.getPhone())
                .location(profile.getLocation())
                .profileImageUrl(profile.getProfileImageUrl())
                .build();
    }

    public UserProfileResponse updateProfile(String authUserId, UpdateUserProfileRequest request) {
        log.info("Updating profile for user: {}", authUserId);
        
        UserProfile profile = userRepository.findByAuthUserId(authUserId)
                .orElseGet(() -> createInitialProfile(authUserId));

        if (request.getEmail() != null) profile.setEmail(request.getEmail());
        if (request.getFirstName() != null) profile.setFirstName(request.getFirstName());
        if (request.getLastName() != null) profile.setLastName(request.getLastName());
        if (request.getPhone() != null) profile.setPhone(request.getPhone());
        if (request.getProfileImageUrl() != null) profile.setProfileImageUrl(request.getProfileImageUrl());
        if (request.getLocation() != null) profile.setLocation(request.getLocation());
        if (request.getBio() != null) profile.setBio(request.getBio());

        profile.setUpdatedAt(Instant.now());

        try {
            profile = userRepository.save(profile);
            return mapToResponse(profile);
        } catch (DuplicateKeyException e) {
            log.error("Duplicate key exception while updating profile for user: {}", authUserId, e);
            throw new DuplicateResourceException("Profile for this user already exists");
        }
    }

    private UserProfile createInitialProfile(String authUserId) {
        return UserProfile.builder()
                .authUserId(authUserId)
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();
    }

    private UserProfileResponse mapToResponse(UserProfile profile) {
        return UserProfileResponse.builder()
                .id(profile.getId())
                .authUserId(profile.getAuthUserId())
                .email(profile.getEmail())
                .firstName(profile.getFirstName())
                .lastName(profile.getLastName())
                .phone(profile.getPhone())
                .profileImageUrl(profile.getProfileImageUrl())
                .location(profile.getLocation())
                .bio(profile.getBio())
                .createdAt(profile.getCreatedAt())
                .updatedAt(profile.getUpdatedAt())
                .build();
    }
}
