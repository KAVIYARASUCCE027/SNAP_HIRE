package com.snaphirepro.auth.service;

import com.snaphirepro.auth.dto.AuthResponse;
import com.snaphirepro.auth.dto.LoginRequest;
import com.snaphirepro.auth.dto.RegisterRequest;
import com.snaphirepro.auth.dto.UserResponse;
import com.snaphirepro.auth.entity.AccountStatus;
import com.snaphirepro.auth.entity.RefreshToken;
import com.snaphirepro.auth.entity.Role;
import com.snaphirepro.auth.entity.User;
import com.snaphirepro.auth.exception.DuplicateEmailException;
import com.snaphirepro.auth.exception.InvalidCredentialsException;
import com.snaphirepro.auth.exception.RoleNotAllowedException;
import com.snaphirepro.auth.exception.TokenException;
import com.snaphirepro.auth.repository.RefreshTokenRepository;
import com.snaphirepro.auth.repository.UserRepository;
import com.snaphirepro.auth.security.JwtTokenProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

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

    @Test
    void testRegisterValidUser() {
        RegisterRequest req = new RegisterRequest();
        req.setEmail("Test@Example.com");
        req.setPassword("Password123!");

        when(userRepository.existsByEmail("test@example.com")).thenReturn(false);
        when(passwordEncoder.encode("Password123!")).thenReturn("hashed-pwd");
        
        User savedUser = User.builder()
                .id("123")
                .email("test@example.com")
                .role(Role.CANDIDATE)
                .status(AccountStatus.ACTIVE)
                .build();
        
        when(userRepository.save(any(User.class))).thenReturn(savedUser);
        when(jwtTokenProvider.generateAccessToken("123", "test@example.com", "CANDIDATE")).thenReturn("access-jwt");

        AuthResponse res = authService.register(req);

        assertNotNull(res);
        assertNotNull(res.getUser());
        assertEquals("123", res.getUser().getId());
        assertEquals("test@example.com", res.getUser().getEmail());
        assertEquals(Role.CANDIDATE, res.getUser().getRole());
        assertEquals(AccountStatus.ACTIVE, res.getUser().getStatus());
        assertEquals("access-jwt", res.getAccessToken());
        assertNotNull(res.getRefreshToken());
        
        verify(userRepository).save(argThat(user -> 
            user.getEmail().equals("test@example.com") &&
            user.getPasswordHash().equals("hashed-pwd") &&
            user.getRole() == Role.CANDIDATE
        ));
        verify(refreshTokenRepository).save(any(RefreshToken.class));
    }

    @Test
    void testRegisterDuplicateEmailThrowsException() {
        RegisterRequest req = new RegisterRequest();
        req.setEmail("test@example.com");
        req.setPassword("pwd");

        when(userRepository.existsByEmail("test@example.com")).thenReturn(true);

        assertThrows(DuplicateEmailException.class, () -> authService.register(req));
    }

    @Test
    void testRegisterRecruiterIsAllowed() {
        RegisterRequest req = new RegisterRequest();
        req.setEmail("recruiter@example.com");
        req.setPassword("Password123!");
        req.setRole(Role.RECRUITER);

        when(userRepository.existsByEmail("recruiter@example.com")).thenReturn(false);
        when(passwordEncoder.encode("Password123!")).thenReturn("hashed-pwd");
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> {
            User u = invocation.getArgument(0);
            u.setId("456");
            return u;
        });
        when(jwtTokenProvider.generateAccessToken("456", "recruiter@example.com", "RECRUITER")).thenReturn("access-jwt");

        AuthResponse res = authService.register(req);

        assertEquals(Role.RECRUITER, res.getUser().getRole());
    }

    @Test
    void testRegisterPrivilegedRolesAreRejected() {
        for (Role privileged : new Role[] { Role.ADMIN, Role.INTERVIEWER }) {
            RegisterRequest req = new RegisterRequest();
            req.setEmail("attacker@example.com");
            req.setPassword("Password123!");
            req.setRole(privileged);

            assertThrows(RoleNotAllowedException.class, () -> authService.register(req));
        }
        verify(userRepository, never()).save(any(User.class));
        verifyNoInteractions(refreshTokenRepository, jwtTokenProvider);
    }

    @Test
    void testLoginDisabledAccountWithWrongPasswordReportsInvalidCredentials() {
        LoginRequest req = new LoginRequest();
        req.setEmail("test@example.com");
        req.setPassword("wrong");

        User user = User.builder().passwordHash("hashed-pwd").status(AccountStatus.DISABLED).build();
        when(userRepository.findByEmail("test@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong", "hashed-pwd")).thenReturn(false);

        // Must not reveal that the account exists and is disabled to someone without the password.
        assertThrows(InvalidCredentialsException.class, () -> authService.login(req));
    }

    @Test
    void testLoginValidCredentials() {
        LoginRequest req = new LoginRequest();
        req.setEmail("test@example.com");
        req.setPassword("Password123!");

        User user = User.builder()
                .id("123")
                .email("test@example.com")
                .passwordHash("hashed-pwd")
                .status(AccountStatus.ACTIVE)
                .role(Role.CANDIDATE)
                .build();

        when(userRepository.findByEmail("test@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("Password123!", "hashed-pwd")).thenReturn(true);
        when(jwtTokenProvider.generateAccessToken("123", "test@example.com", "CANDIDATE")).thenReturn("access-jwt");

        AuthResponse res = authService.login(req);

        assertEquals("access-jwt", res.getAccessToken());
        assertNotNull(res.getRefreshToken());
        
        verify(userRepository).save(user); // last login updated
        verify(refreshTokenRepository).save(any(RefreshToken.class));
    }

    @Test
    void testLoginInvalidPasswordThrowsException() {
        LoginRequest req = new LoginRequest();
        req.setEmail("test@example.com");
        req.setPassword("wrong");

        User user = User.builder().passwordHash("hashed-pwd").status(AccountStatus.ACTIVE).build();
        when(userRepository.findByEmail("test@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong", "hashed-pwd")).thenReturn(false);

        assertThrows(InvalidCredentialsException.class, () -> authService.login(req));
    }
}
