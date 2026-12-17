package com.snaphirepro.auth.service;

import com.snaphirepro.auth.dto.AuthResponse;
import com.snaphirepro.auth.dto.LoginRequest;
import com.snaphirepro.auth.entity.AccountStatus;
import com.snaphirepro.auth.entity.Role;
import com.snaphirepro.auth.entity.User;
import com.snaphirepro.auth.exception.AccountDisabledException;
import com.snaphirepro.auth.exception.GoogleSignInRejectedException;
import com.snaphirepro.auth.exception.InvalidCredentialsException;
import com.snaphirepro.auth.exception.RoleNotAllowedException;
import com.snaphirepro.auth.repository.RefreshTokenRepository;
import com.snaphirepro.auth.repository.UserRepository;
import com.snaphirepro.auth.security.GoogleIdTokenVerifier.GoogleIdentity;
import com.snaphirepro.auth.security.JwtTokenProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** "Sign in with Google", once Google has vouched for the person: who gets in, who gets an account. */
@ExtendWith(MockitoExtension.class)
class AuthServiceGoogleSignInTest {

    @Mock
    private UserRepository userRepository;
    @Mock
    private RefreshTokenRepository refreshTokenRepository;
    @Mock
    private PasswordEncoder passwordEncoder;
    @Mock
    private JwtTokenProvider jwtTokenProvider;

    @InjectMocks
    private AuthService authService;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(authService, "refreshTokenExpirySeconds", 604800L);
    }

    private static GoogleIdentity google(boolean emailVerified) {
        return new GoogleIdentity("google-sub-1", "Priya.Nair@Gmail.com", emailVerified, "Priya", "Nair");
    }

    @Test
    void aNewGoogleAccountGetsAPasswordlessAccountOfTheChosenType() {
        when(userRepository.findByEmail("priya.nair@gmail.com")).thenReturn(Optional.empty());
        when(userRepository.save(any(User.class))).thenAnswer(call -> {
            User user = call.getArgument(0);
            user.setId("user-9");
            return user;
        });

        AuthService.GoogleAccount account = authService.findOrCreateGoogleUser(google(true), Role.RECRUITER);

        assertTrue(account.created());
        User user = account.user();
        assertEquals("priya.nair@gmail.com", user.getEmail());
        assertEquals(Role.RECRUITER, user.getRole());
        assertEquals("google-sub-1", user.getGoogleSubject());
        assertNull(user.getPasswordHash());
        assertEquals(AccountStatus.ACTIVE, user.getStatus());
        assertNotNull(user.getLastLoginAt());
    }

    @Test
    void anExistingAccountWithTheSameVerifiedEmailIsSignedIntoAndLinked() {
        User existing = User.builder().id("user-1").email("priya.nair@gmail.com").passwordHash("hashed")
                .role(Role.CANDIDATE).status(AccountStatus.ACTIVE).build();
        when(userRepository.findByEmail("priya.nair@gmail.com")).thenReturn(Optional.of(existing));
        when(userRepository.save(any(User.class))).thenAnswer(call -> call.getArgument(0));

        // Asking for a recruiter account changes nothing for an existing candidate.
        AuthService.GoogleAccount account = authService.findOrCreateGoogleUser(google(true), Role.RECRUITER);

        assertFalse(account.created());
        assertEquals(Role.CANDIDATE, account.user().getRole());
        assertEquals("google-sub-1", existing.getGoogleSubject());
        assertEquals("hashed", existing.getPasswordHash()); // the password still works too
    }

    @Test
    void anUnverifiedGoogleEmailIsRefused() {
        GoogleSignInRejectedException e = assertThrows(GoogleSignInRejectedException.class,
                () -> authService.findOrCreateGoogleUser(google(false), Role.CANDIDATE));

        assertEquals("unverified_email", e.getReason());
        verify(userRepository, never()).save(any());
    }

    @Test
    void anAccountLinkedToAnotherGoogleAccountIsRefused() {
        User existing = User.builder().id("user-1").email("priya.nair@gmail.com").googleSubject("someone-else")
                .role(Role.CANDIDATE).status(AccountStatus.ACTIVE).build();
        when(userRepository.findByEmail("priya.nair@gmail.com")).thenReturn(Optional.of(existing));

        GoogleSignInRejectedException e = assertThrows(GoogleSignInRejectedException.class,
                () -> authService.findOrCreateGoogleUser(google(true), Role.CANDIDATE));

        assertEquals("linked_elsewhere", e.getReason());
        verify(userRepository, never()).save(any());
    }

    @Test
    void aDisabledAccountStaysDisabled() {
        User existing = User.builder().id("user-1").email("priya.nair@gmail.com")
                .role(Role.CANDIDATE).status(AccountStatus.DISABLED).build();
        when(userRepository.findByEmail("priya.nair@gmail.com")).thenReturn(Optional.of(existing));

        assertThrows(AccountDisabledException.class, () -> authService.findOrCreateGoogleUser(google(true), Role.CANDIDATE));
    }

    @Test
    void googleSignInCannotCreateAnAdmin() {
        when(userRepository.findByEmail("priya.nair@gmail.com")).thenReturn(Optional.empty());

        assertThrows(RoleNotAllowedException.class, () -> authService.findOrCreateGoogleUser(google(true), Role.ADMIN));
        verify(userRepository, never()).save(any());
    }

    @Test
    void aSessionIsIssuedForTheAccount() {
        User user = User.builder().id("user-9").email("priya.nair@gmail.com").role(Role.CANDIDATE).status(AccountStatus.ACTIVE).build();
        when(userRepository.findById("user-9")).thenReturn(Optional.of(user));
        when(jwtTokenProvider.generateAccessToken("user-9", "priya.nair@gmail.com", "CANDIDATE")).thenReturn("access-jwt");

        AuthResponse session = authService.issueSession("user-9");

        assertEquals("access-jwt", session.getAccessToken());
        assertNotNull(session.getRefreshToken());
        assertEquals("user-9", session.getUser().getId());
    }

    @Test
    void aGoogleOnlyAccountCannotSignInWithAPassword() {
        User googleOnly = User.builder().id("user-9").email("priya.nair@gmail.com").googleSubject("google-sub-1")
                .role(Role.CANDIDATE).status(AccountStatus.ACTIVE).build();
        when(userRepository.findByEmail("priya.nair@gmail.com")).thenReturn(Optional.of(googleOnly));
        LoginRequest login = new LoginRequest();
        login.setEmail("priya.nair@gmail.com");
        login.setPassword("guess");

        assertThrows(InvalidCredentialsException.class, () -> authService.login(login));
        verify(passwordEncoder, never()).matches(any(), any());
    }
}
