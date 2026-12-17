package com.snaphirepro.auth.service;

import com.snaphirepro.auth.dto.AuthResponse;
import com.snaphirepro.auth.dto.LoginRequest;
import com.snaphirepro.auth.dto.RegisterRequest;
import com.snaphirepro.auth.dto.UserResponse;
import com.snaphirepro.auth.entity.AccountStatus;
import com.snaphirepro.auth.entity.RefreshToken;
import com.snaphirepro.auth.entity.Role;
import com.snaphirepro.auth.entity.User;
import com.snaphirepro.auth.exception.AccountDisabledException;
import com.snaphirepro.auth.exception.DuplicateEmailException;
import com.snaphirepro.auth.exception.GoogleSignInRejectedException;
import com.snaphirepro.auth.exception.InvalidCredentialsException;
import com.snaphirepro.auth.exception.RoleNotAllowedException;
import com.snaphirepro.auth.exception.TokenException;
import com.snaphirepro.auth.repository.RefreshTokenRepository;
import com.snaphirepro.auth.repository.UserRepository;
import com.snaphirepro.auth.security.GoogleIdTokenVerifier;
import com.snaphirepro.auth.security.JwtTokenProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.Base64;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider tokenProvider;

    /**
     * Roles anyone may pick for themselves on the public /register endpoint. ADMIN and INTERVIEWER
     * carry elevated access (every service treats ADMIN as fully trusted), so they must never be
     * self-assigned — accepting the role straight from the request body let anyone register as ADMIN.
     */
    private static final Set<Role> SELF_REGISTRATION_ROLES = EnumSet.of(Role.CANDIDATE, Role.RECRUITER);

    @Value("${jwt.refresh-token-expiry}")
    private long refreshTokenExpirySeconds;

    public AuthResponse register(RegisterRequest request) {
        Role userRole = request.getRole() != null ? request.getRole() : Role.CANDIDATE;
        if (!SELF_REGISTRATION_ROLES.contains(userRole)) {
            throw new RoleNotAllowedException("Self-registration is only available for candidate and recruiter accounts");
        }

        String normalizedEmail = request.getEmail().trim().toLowerCase();

        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new DuplicateEmailException("Email already exists");
        }

        User user = User.builder()
                .email(normalizedEmail)
                .passwordHash(passwordEncoder.encode(request.getPassword()))
                .role(userRole)
                .status(AccountStatus.ACTIVE)
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();

        try {
            user = userRepository.save(user);
        } catch (DuplicateKeyException e) {
            throw new DuplicateEmailException("Email already exists");
        }
        
        String accessToken = tokenProvider.generateAccessToken(user.getId(), user.getEmail(), user.getRole().name());
        String refreshToken = generateAndStoreRefreshToken(user.getId());

        return AuthResponse.builder()
                .accessToken(accessToken)
                .refreshToken(refreshToken)
                .user(mapToUserResponse(user))
                .build();
    }

    public AuthResponse login(LoginRequest request) {
        String normalizedEmail = request.getEmail().trim().toLowerCase();
        
        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new InvalidCredentialsException("Invalid email or password"));

        // Password first: checking the account status before it told anyone who merely knew an
        // email address whether that account exists and is disabled. An account created with
        // "Sign in with Google" has no password, so it can only sign in that way.
        if (user.getPasswordHash() == null || !passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            throw new InvalidCredentialsException("Invalid email or password");
        }

        if (user.getStatus() == AccountStatus.DISABLED) {
            throw new AccountDisabledException("Account is disabled");
        }

        user.setLastLoginAt(Instant.now());
        userRepository.save(user);

        log.info("User {} successfully logged in", user.getId());

        String accessToken = tokenProvider.generateAccessToken(user.getId(), user.getEmail(), user.getRole().name());
        String refreshToken = generateAndStoreRefreshToken(user.getId());

        return AuthResponse.builder()
                .accessToken(accessToken)
                .refreshToken(refreshToken)
                .user(mapToUserResponse(user))
                .build();
    }

    /** The account a Google sign-in resolved to, and whether that sign-in created it. */
    public record GoogleAccount(User user, boolean created) {
    }

    /**
     * "Sign in with Google", once Google has vouched for the person: a Google account whose verified
     * email matches an existing account signs into it (and is linked to it); otherwise a new account
     * of {@code requestedRole} is created, with no password.
     */
    public GoogleAccount findOrCreateGoogleUser(GoogleIdTokenVerifier.GoogleIdentity google, Role requestedRole) {
        if (!google.emailVerified()) {
            // Matching accounts by an email address Google has not verified would let anyone claim it.
            throw new GoogleSignInRejectedException("unverified_email",
                    "Your Google account's email address isn't verified yet. Verify it with Google, then try again.");
        }
        String email = google.email().trim().toLowerCase();
        Instant now = Instant.now();

        User user = userRepository.findByEmail(email).orElse(null);
        boolean created = user == null;
        if (created) {
            Role role = requestedRole != null ? requestedRole : Role.CANDIDATE;
            if (!SELF_REGISTRATION_ROLES.contains(role)) {
                throw new RoleNotAllowedException("Self-registration is only available for candidate and recruiter accounts");
            }
            user = User.builder()
                    .email(email)
                    .googleSubject(google.subject())
                    .role(role)
                    .status(AccountStatus.ACTIVE)
                    .createdAt(now)
                    .updatedAt(now)
                    .build();
        } else {
            if (user.getGoogleSubject() != null && !user.getGoogleSubject().equals(google.subject())) {
                throw new GoogleSignInRejectedException("linked_elsewhere", "This email address is linked to a different Google account.");
            }
            if (user.getStatus() == AccountStatus.DISABLED) {
                throw new AccountDisabledException("Account is disabled");
            }
            if (user.getGoogleSubject() == null) {
                user.setGoogleSubject(google.subject());
                user.setUpdatedAt(now);
            }
        }
        user.setLastLoginAt(now);

        try {
            user = userRepository.save(user);
        } catch (DuplicateKeyException e) {
            // The same email registered in the moment between the lookup and this save.
            throw new DuplicateEmailException("Email already exists");
        }
        log.info("User {} signed in with Google{}", user.getId(), created ? " (new account)" : "");
        return new GoogleAccount(user, created);
    }

    /** A fresh session (access + refresh token) for an account that has already proved who it is. */
    public AuthResponse issueSession(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new InvalidCredentialsException("Account not found"));
        if (user.getStatus() == AccountStatus.DISABLED) {
            throw new AccountDisabledException("Account is disabled");
        }
        return AuthResponse.builder()
                .accessToken(tokenProvider.generateAccessToken(user.getId(), user.getEmail(), user.getRole().name()))
                .refreshToken(generateAndStoreRefreshToken(user.getId()))
                .user(mapToUserResponse(user))
                .build();
    }

    public String generateAndStoreRefreshToken(String userId) {
        String rawToken = UUID.randomUUID().toString();
        String tokenHash = hashToken(rawToken);

        RefreshToken refreshToken = RefreshToken.builder()
                .userId(userId)
                .tokenHash(tokenHash)
                .createdAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(refreshTokenExpirySeconds))
                .build();

        refreshTokenRepository.save(refreshToken);
        return rawToken;
    }

    public AuthResponse refresh(String rawToken) {
        String tokenHash = hashToken(rawToken);

        RefreshToken refreshToken = refreshTokenRepository.findByTokenHash(tokenHash)
                .orElseThrow(() -> new TokenException("Invalid refresh token"));

        if (refreshToken.getRevokedAt() != null) {
            throw new TokenException("Refresh token revoked");
        }

        if (refreshToken.getExpiresAt().isBefore(Instant.now())) {
            throw new TokenException("Refresh token expired");
        }

        User user = userRepository.findById(refreshToken.getUserId())
                .orElseThrow(() -> new TokenException("User not found"));

        if (user.getStatus() == AccountStatus.DISABLED) {
            throw new AccountDisabledException("Account is disabled");
        }

        // Revoke old token
        refreshToken.setRevokedAt(Instant.now());
        refreshTokenRepository.save(refreshToken);

        // Generate new tokens
        String newAccessToken = tokenProvider.generateAccessToken(user.getId(), user.getEmail(), user.getRole().name());
        String newRefreshToken = generateAndStoreRefreshToken(user.getId());

        return AuthResponse.builder()
                .accessToken(newAccessToken)
                .refreshToken(newRefreshToken)
                .user(mapToUserResponse(user))
                .build();
    }

    public void logout(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) return;

        String tokenHash = hashToken(rawToken);
        refreshTokenRepository.findByTokenHash(tokenHash).ifPresent(token -> {
            token.setRevokedAt(Instant.now());
            refreshTokenRepository.save(token);
        });
    }

    public UserResponse getCurrentUser(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new InvalidCredentialsException("User not found"));
        return mapToUserResponse(user);
    }

    private String hashToken(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("Failed to hash token", e);
        }
    }

    private UserResponse mapToUserResponse(User user) {
        return UserResponse.builder()
                .id(user.getId())
                .email(user.getEmail())
                .role(user.getRole())
                .status(user.getStatus())
                .createdAt(user.getCreatedAt())
                .updatedAt(user.getUpdatedAt())
                .lastLoginAt(user.getLastLoginAt())
                .build();
    }
}
