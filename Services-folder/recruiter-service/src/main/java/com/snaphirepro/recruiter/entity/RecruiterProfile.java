package com.snaphirepro.recruiter.entity;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/**
 * Stores recruiter-specific profile data in the {@code snaphire_recruiters} Atlas database.
 * One document per recruiter, keyed by their auth-service user ID.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Document(collection = "recruiter_profiles")
public class RecruiterProfile {

    @Id
    private String id;

    /** The user ID from auth-service (JWT sub claim). Unique per recruiter. */
    @Indexed(unique = true)
    private String authUserId;

    // ── Personal Details ────────────────────────────────────────────────────
    private String firstName;
    private String lastName;
    private String email;
    private String phone;
    private String designation;    // e.g. "HR Manager", "Talent Acquisition Lead"
    private String profileImageUrl;
    private String linkedinUrl;

    // ── Company Details ─────────────────────────────────────────────────────
    private String companyName;
    private String companySize;    // e.g. "1-10", "11-50", "51-200", "500+"
    private String companyWebsite;
    private String companyLogoUrl;
    private String companyLocation;
    private String companyDescription;
    private String industry;       // e.g. "Technology", "Finance", "Healthcare"

    // ── Meta ─────────────────────────────────────────────────────────────────
    @CreatedDate
    private Instant createdAt;

    @LastModifiedDate
    private Instant updatedAt;
}
