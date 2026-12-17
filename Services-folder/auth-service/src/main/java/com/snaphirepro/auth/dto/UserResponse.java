package com.snaphirepro.auth.dto;

import com.snaphirepro.auth.entity.AccountStatus;
import com.snaphirepro.auth.entity.Role;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;

@Data
@Builder
public class UserResponse {
    private String id;
    private String email;
    private Role role;
    private AccountStatus status;
    private Instant createdAt;
    private Instant updatedAt;
    private Instant lastLoginAt;
}
