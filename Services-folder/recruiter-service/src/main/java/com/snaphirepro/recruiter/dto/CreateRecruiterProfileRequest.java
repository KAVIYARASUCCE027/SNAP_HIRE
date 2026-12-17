package com.snaphirepro.recruiter.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Request body for creating or updating a recruiter profile.
 * All fields are optional — only non-null fields are applied during updates.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class CreateRecruiterProfileRequest {

    // ── Personal Details ─────────────────────────────────────────────────────
    @Size(max = 50, message = "First name must not exceed 50 characters")
    private String firstName;

    @Size(max = 50, message = "Last name must not exceed 50 characters")
    private String lastName;

    @Email(message = "Email should be valid")
    private String email;

    @Size(max = 20, message = "Phone must not exceed 20 characters")
    private String phone;

    @Size(max = 100, message = "Designation must not exceed 100 characters")
    private String designation;

    @Size(max = 500, message = "Profile image URL must not exceed 500 characters")
    private String profileImageUrl;

    @Size(max = 300, message = "LinkedIn URL must not exceed 300 characters")
    private String linkedinUrl;

    // ── Company Details ───────────────────────────────────────────────────────
    @Size(max = 150, message = "Company name must not exceed 150 characters")
    private String companyName;

    private String companySize;   // "1-10", "11-50", "51-200", "201-500", "500+"

    @Size(max = 500, message = "Company website URL must not exceed 500 characters")
    private String companyWebsite;

    @Size(max = 500, message = "Company logo URL must not exceed 500 characters")
    private String companyLogoUrl;

    @Size(max = 200, message = "Company location must not exceed 200 characters")
    private String companyLocation;

    @Size(max = 1000, message = "Company description must not exceed 1000 characters")
    private String companyDescription;

    @Size(max = 100, message = "Industry must not exceed 100 characters")
    private String industry;
}
