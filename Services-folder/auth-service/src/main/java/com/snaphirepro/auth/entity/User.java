package com.snaphirepro.auth.entity;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Document(collection = "users")
public class User {

    @Id
    private String id;

    @Indexed(unique = true)
    private String email;

    /** Null for an account created with "Sign in with Google", which has no password. */
    private String passwordHash;

    /** The Google account ("sub" claim) linked through "Sign in with Google", if any. */
    private String googleSubject;

    private Role role;

    private AccountStatus status;

    private Instant createdAt;

    private Instant updatedAt;

    private Instant lastLoginAt;
}
