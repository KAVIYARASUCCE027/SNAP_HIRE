package com.snaphirepro.user.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Minimal identity view of a user, safe to hand to a recruiter who is looking at
 * someone who applied to one of their jobs. Deliberately omits bio and audit fields.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserSummaryResponse {
    private String authUserId;
    private String firstName;
    private String lastName;
    private String email;
    private String phone;
    private String location;
    private String profileImageUrl;
}
