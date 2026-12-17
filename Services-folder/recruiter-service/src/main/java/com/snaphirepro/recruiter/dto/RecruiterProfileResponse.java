package com.snaphirepro.recruiter.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

/** Read-only view of a recruiter profile returned by the API. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RecruiterProfileResponse {

    private String id;
    private String authUserId;

    // Personal
    private String firstName;
    private String lastName;
    private String email;
    private String phone;
    private String designation;
    private String profileImageUrl;
    private String linkedinUrl;

    // Company
    private String companyName;
    private String companySize;
    private String companyWebsite;
    private String companyLogoUrl;
    private String companyLocation;
    private String companyDescription;
    private String industry;

    private Instant createdAt;
    private Instant updatedAt;
}
