package com.snaphirepro.auth.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.Builder;
import lombok.Data;

@Data
@Builder
@JsonInclude(JsonInclude.Include.NON_NULL)
public class AuthResponse {
    private String accessToken;
    
    private String refreshToken;
    
    private UserResponse user;

    // Sign in with Google only (left out of the JSON otherwise): whether this sign-in created the
    // account, the name on the Google account so the frontend can fill in the new profile, which page
    // the person started from ("signin"/"signup"), and where in the app to go next.
    private Boolean newAccount;

    private String firstName;

    private String lastName;

    private String mode;

    private String returnTo;
}
