package com.snaphirepro.auth.controller;

import tools.jackson.databind.ObjectMapper;
import com.snaphirepro.auth.dto.AuthResponse;
import com.snaphirepro.auth.dto.LoginRequest;
import com.snaphirepro.auth.dto.RegisterRequest;
import com.snaphirepro.auth.dto.UserResponse;
import com.snaphirepro.auth.entity.Role;
import com.snaphirepro.auth.security.JwtTokenProvider;
import com.snaphirepro.auth.service.AuthService;
import com.snaphirepro.auth.service.GoogleOAuthService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = AuthController.class)
@AutoConfigureMockMvc(addFilters = false) // Disable security filters for simple controller test
class AuthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AuthService authService;

    @MockitoBean
    private GoogleOAuthService googleOAuthService;

    @MockitoBean
    private JwtTokenProvider jwtTokenProvider;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void testRegisterEndpoint() throws Exception {
        RegisterRequest req = new RegisterRequest();
        req.setEmail("test@example.com");
        req.setPassword("Password123!");

        UserResponse userRes = UserResponse.builder()
                .id("123")
                .email("test@example.com")
                .role(Role.CANDIDATE)
                .build();

        AuthResponse res = AuthResponse.builder()
                .accessToken("access-token")
                .refreshToken("raw-refresh-token")
                .user(userRes)
                .build();

        when(authService.register(any(RegisterRequest.class))).thenReturn(res);

        mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.user.id").value("123"))
                .andExpect(jsonPath("$.user.role").value("CANDIDATE"));
    }

    @Test
    void testLoginEndpointSetsCookie() throws Exception {
        LoginRequest req = new LoginRequest();
        req.setEmail("test@example.com");
        req.setPassword("Password123!");

        AuthResponse res = AuthResponse.builder()
                .accessToken("access-token")
                .refreshToken("raw-refresh-token")
                .build();

        when(authService.login(any(LoginRequest.class))).thenReturn(res);

        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").value("access-token"))
                .andExpect(cookie().exists("refresh_token"))
                .andExpect(cookie().httpOnly("refresh_token", true))
                .andExpect(cookie().value("refresh_token", "raw-refresh-token"));
    }

    @Test
    void googleConfigSaysWhetherTheButtonWorksYet() throws Exception {
        when(googleOAuthService.isEnabled()).thenReturn(false);
        when(googleOAuthService.startUrl()).thenReturn("http://localhost:5000/auth/google/authorize");

        mockMvc.perform(get("/api/v1/auth/google/config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(false))
                .andExpect(jsonPath("$.startUrl").value("http://localhost:5000/auth/google/authorize"));
    }

    @Test
    void googleAuthorizeSendsTheBrowserToGoogleWithTheStateCookie() throws Exception {
        when(googleOAuthService.isEnabled()).thenReturn(true);
        when(googleOAuthService.stateCookiePath()).thenReturn("/auth/google");
        when(googleOAuthService.start("RECRUITER", "signup", "/recruiter/jobs", "http://localhost:5173"))
                .thenReturn(new GoogleOAuthService.Start("https://accounts.google.com/o/oauth2/v2/auth?client_id=x", "signed-state"));

        mockMvc.perform(get("/api/v1/auth/google/authorize")
                .param("role", "RECRUITER").param("mode", "signup").param("returnTo", "/recruiter/jobs")
                .param("origin", "http://localhost:5173"))
                .andExpect(status().isFound())
                .andExpect(header().string("Location", "https://accounts.google.com/o/oauth2/v2/auth?client_id=x"))
                .andExpect(cookie().value("google_oauth", "signed-state"))
                .andExpect(cookie().httpOnly("google_oauth", true))
                .andExpect(cookie().path("google_oauth", "/auth/google"));
    }

    @Test
    void googleAuthorizeWhileOffGoesBackToTheAppWithAMessage() throws Exception {
        when(googleOAuthService.isEnabled()).thenReturn(false);
        when(googleOAuthService.notConfiguredRedirect("CANDIDATE", null, null))
                .thenReturn("http://localhost:5190/auth/google/callback#error=not_configured&role=CANDIDATE&mode=signin");

        mockMvc.perform(get("/api/v1/auth/google/authorize").param("role", "CANDIDATE"))
                .andExpect(status().isFound())
                .andExpect(header().string("Location", "http://localhost:5190/auth/google/callback#error=not_configured&role=CANDIDATE&mode=signin"));
    }

    @Test
    void googleCallbackUsesAndClearsTheStateCookie() throws Exception {
        when(googleOAuthService.stateCookiePath()).thenReturn("/auth/google");
        when(googleOAuthService.complete("auth-code", "state-1", null, "signed-state"))
                .thenReturn("http://localhost:5190/auth/google/callback#code=one-time&role=CANDIDATE&mode=signin");

        mockMvc.perform(get("/api/v1/auth/google/callback").param("code", "auth-code").param("state", "state-1")
                .cookie(new jakarta.servlet.http.Cookie("google_oauth", "signed-state")))
                .andExpect(status().isFound())
                .andExpect(header().string("Location", "http://localhost:5190/auth/google/callback#code=one-time&role=CANDIDATE&mode=signin"))
                .andExpect(cookie().maxAge("google_oauth", 0))
                // Same path as when it was set, or the browser would keep the old cookie.
                .andExpect(cookie().path("google_oauth", "/auth/google"));
    }

    @Test
    void googleExchangeSignsInLikeALoginAndSaysWhetherTheAccountIsNew() throws Exception {
        AuthResponse res = AuthResponse.builder()
                .accessToken("access-token")
                .refreshToken("raw-refresh-token")
                .user(UserResponse.builder().id("9").email("priya.nair@gmail.com").role(Role.CANDIDATE).build())
                .newAccount(true).firstName("Priya").lastName("Nair").mode("signup")
                .build();
        when(googleOAuthService.exchange("one-time")).thenReturn(res);

        mockMvc.perform(post("/api/v1/auth/google/exchange")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"one-time\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.newAccount").value(true))
                .andExpect(jsonPath("$.firstName").value("Priya"))
                .andExpect(jsonPath("$.mode").value("signup"))
                .andExpect(cookie().value("refresh_token", "raw-refresh-token"));
    }

    @Test
    void googleExchangeNeedsTheCode() throws Exception {
        mockMvc.perform(post("/api/v1/auth/google/exchange")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\" \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void ordinaryLoginsDoNotGrowTheGoogleFields() throws Exception {
        LoginRequest req = new LoginRequest();
        req.setEmail("test@example.com");
        req.setPassword("Password123!");
        when(authService.login(any(LoginRequest.class))).thenReturn(AuthResponse.builder().accessToken("access-token").build());

        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.newAccount").doesNotExist())
                .andExpect(jsonPath("$.firstName").doesNotExist());
    }
}
