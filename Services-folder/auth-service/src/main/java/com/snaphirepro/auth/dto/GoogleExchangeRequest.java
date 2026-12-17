package com.snaphirepro.auth.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class GoogleExchangeRequest {

    /** The one-time code the web app received at /auth/google/callback after Google sign-in. */
    @NotBlank(message = "Sign-in code is required")
    private String code;
}
