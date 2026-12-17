package com.snaphirepro.auth.service;

import com.snaphirepro.auth.config.GoogleOAuthSettings;
import com.snaphirepro.auth.dto.AuthResponse;
import com.snaphirepro.auth.dto.UserResponse;
import com.snaphirepro.auth.entity.GoogleSignInHandoff;
import com.snaphirepro.auth.entity.Role;
import com.snaphirepro.auth.entity.User;
import com.snaphirepro.auth.exception.GoogleSignInRejectedException;
import com.snaphirepro.auth.exception.GoogleSignInUnavailableException;
import com.snaphirepro.auth.exception.InvalidGoogleTokenException;
import com.snaphirepro.auth.security.GoogleIdTokenVerifier;
import com.snaphirepro.auth.security.GoogleIdTokenVerifier.GoogleIdentity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.time.Instant;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** The authorization-code flow: off to Google, back again, and the one-time hand-over to the web app. */
@ExtendWith(MockitoExtension.class)
class GoogleOAuthServiceTest {

    private static final String SECRET = "test-jwt-secret-that-is-long-enough-0123456789";
    private static final String TOKEN_URI = "https://oauth2.example.test/token";

    @Mock
    private GoogleIdTokenVerifier verifier;
    @Mock
    private AuthService authService;
    @Mock
    private MongoTemplate mongoTemplate;

    private MockRestServiceServer google;
    private GoogleOAuthService service;

    private static GoogleOAuthSettings settings(String clientId, String clientSecret) {
        return new GoogleOAuthSettings(clientId, clientSecret, "http://localhost:8080/api/v1/auth/google/callback",
                "http://localhost:5190/", "http://localhost:5173, https://app.snaphire.test/ ,https://*.example.com",
                "https://accounts.example.test/auth", TOKEN_URI, "https://keys.example.test/jwks");
    }

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        google = MockRestServiceServer.bindTo(builder).build();
        service = new GoogleOAuthService(settings("client-123.apps.googleusercontent.com", "client-secret"),
                verifier, authService, mongoTemplate, builder.build(), SECRET);
    }

    private static Map<String, String> query(String url) {
        return UriComponentsBuilder.fromUriString(url).build().getQueryParams().toSingleValueMap();
    }

    private static Map<String, String> fragment(String url) {
        return UriComponentsBuilder.fromUriString("http://x/?" + url.substring(url.indexOf('#') + 1)).build()
                .getQueryParams().toSingleValueMap();
    }

    @Test
    void itIsOffUntilBothTheClientIdAndSecretAreSet() {
        GoogleOAuthService noSecret = new GoogleOAuthService(settings("client-123", ""), verifier, authService, mongoTemplate,
                RestClient.create(), SECRET);

        assertFalse(noSecret.isEnabled());
        assertThrows(GoogleSignInUnavailableException.class, () -> noSecret.start("CANDIDATE", "signin", null, null));
        assertEquals("http://localhost:5190/auth/google/callback#error=not_configured&role=RECRUITER&mode=signup",
                noSecret.notConfiguredRedirect("RECRUITER", "signup", null));
    }

    @Test
    void startSendsTheBrowserToGoogleWithStateAndAPkceChallenge() {
        GoogleOAuthService.Start start = service.start("RECRUITER", "signup", "/recruiter/jobs", null);

        assertTrue(start.googleUrl().startsWith("https://accounts.example.test/auth?"));
        Map<String, String> q = query(start.googleUrl());
        assertEquals("client-123.apps.googleusercontent.com", q.get("client_id"));
        assertEquals("code", q.get("response_type"));
        assertEquals("S256", q.get("code_challenge_method"));
        assertEquals("select_account", q.get("prompt"));
        assertTrue(start.googleUrl().contains("scope=openid%20email%20profile"));

        GoogleOAuthService.PendingSignIn pending = service.readPending(start.stateCookie());
        assertEquals(q.get("state"), pending.state());
        assertEquals(GoogleOAuthService.sha256Base64Url(pending.codeVerifier()), q.get("code_challenge"));
        assertEquals(Role.RECRUITER, pending.role());
        assertEquals("signup", pending.mode());
        assertEquals("/recruiter/jobs", pending.returnTo());
    }

    @Test
    void anythingButAPathInsideTheAppIsDroppedFromReturnTo() {
        assertNull(GoogleOAuthService.safeReturnTo("https://evil.example.com"));
        assertNull(GoogleOAuthService.safeReturnTo("//evil.example.com/x"));
        assertNull(GoogleOAuthService.safeReturnTo("/\\evil"));
        assertEquals("/candidate/jobs?page=2", GoogleOAuthService.safeReturnTo("/candidate/jobs?page=2"));
        assertEquals(Role.CANDIDATE, GoogleOAuthService.parseRole("ADMIN"));
    }

    @Test
    void googlesAnswerIsTurnedIntoAOneTimeCodeForTheWebApp() {
        GoogleOAuthService.Start start = service.start("CANDIDATE", "signin", null, null);
        String state = query(start.googleUrl()).get("state");
        google.expect(requestTo(TOKEN_URI))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().formDataContains(Map.of("code", "auth-code", "client_secret", "client-secret",
                        "grant_type", "authorization_code", "redirect_uri", "http://localhost:8080/api/v1/auth/google/callback")))
                .andRespond(withSuccess("{\"id_token\":\"google-id-token\",\"access_token\":\"x\"}", MediaType.APPLICATION_JSON));
        GoogleIdentity identity = new GoogleIdentity("sub-1", "kiran@gmail.com", true, "Kiran", "Shah");
        when(verifier.verify("google-id-token")).thenReturn(identity);
        when(authService.findOrCreateGoogleUser(identity, Role.CANDIDATE))
                .thenReturn(new AuthService.GoogleAccount(User.builder().id("user-7").build(), true));

        String target = service.complete("auth-code", state, null, start.stateCookie());

        google.verify();
        assertTrue(target.startsWith("http://localhost:5190/auth/google/callback#code="));
        ArgumentCaptor<GoogleSignInHandoff> saved = ArgumentCaptor.forClass(GoogleSignInHandoff.class);
        verify(mongoTemplate).insert(saved.capture());
        GoogleSignInHandoff handoff = saved.getValue();
        assertEquals(GoogleOAuthService.sha256Base64Url(fragment(target).get("code")), handoff.getCodeHash());
        assertEquals("user-7", handoff.getUserId());
        assertTrue(handoff.isNewAccount());
        assertEquals("Kiran", handoff.getFirstName());
        assertTrue(handoff.getExpiresAt().isAfter(Instant.now()));
    }

    @Test
    void aStateThatIsNotOursIsRefusedBeforeGoogleIsAsked() {
        GoogleOAuthService.Start start = service.start("CANDIDATE", "signin", null, null);

        String target = service.complete("auth-code", "forged-state", null, start.stateCookie());

        assertEquals("expired", fragment(target).get("error"));
        verifyNoInteractions(verifier, authService);
    }

    @Test
    void aBrowserWithoutTheStateCookieIsRefused() {
        assertEquals("expired", fragment(service.complete("auth-code", "some-state", null, null)).get("error"));
    }

    @Test
    void cancellingAtGoogleComesBackAsCancelled() {
        GoogleOAuthService.Start start = service.start("RECRUITER", "signin", null, null);

        Map<String, String> back = fragment(service.complete(null, null, "access_denied", start.stateCookie()));

        assertEquals("cancelled", back.get("error"));
        assertEquals("RECRUITER", back.get("role"));
    }

    @Test
    void aRefusedAccountComesBackWithTheReason() {
        GoogleOAuthService.Start start = service.start("CANDIDATE", "signin", null, null);
        google.expect(requestTo(TOKEN_URI)).andRespond(withSuccess("{\"id_token\":\"t\"}", MediaType.APPLICATION_JSON));
        GoogleIdentity identity = new GoogleIdentity("sub-1", "kiran@gmail.com", false, "Kiran", "Shah");
        when(verifier.verify("t")).thenReturn(identity);
        when(authService.findOrCreateGoogleUser(identity, Role.CANDIDATE))
                .thenThrow(new GoogleSignInRejectedException("unverified_email", "not verified"));

        String target = service.complete("auth-code", query(start.googleUrl()).get("state"), null, start.stateCookie());

        assertEquals("unverified_email", fragment(target).get("error"));
        verify(mongoTemplate, never()).insert(any(GoogleSignInHandoff.class));
    }

    @Test
    void aFailureAtGoogleComesBackAsAGoogleError() {
        GoogleOAuthService.Start start = service.start("CANDIDATE", "signin", null, null);
        google.expect(requestTo(TOKEN_URI)).andRespond(withServerError());

        String target = service.complete("auth-code", query(start.googleUrl()).get("state"), null, start.stateCookie());

        assertEquals("google_error", fragment(target).get("error"));
    }

    @Test
    void theSignInFinishesInTheWebAppItStartedOnWhenThatIsOneOfOurs() {
        GoogleOAuthService.Start start = service.start("CANDIDATE", "signin", null, "http://localhost:5173");
        google.expect(requestTo(TOKEN_URI)).andRespond(withSuccess("{\"id_token\":\"t\"}", MediaType.APPLICATION_JSON));
        GoogleIdentity identity = new GoogleIdentity("sub-1", "kiran@gmail.com", true, "Kiran", "Shah");
        when(verifier.verify("t")).thenReturn(identity);
        when(authService.findOrCreateGoogleUser(identity, Role.CANDIDATE))
                .thenReturn(new AuthService.GoogleAccount(User.builder().id("user-7").build(), false));

        String target = service.complete("auth-code", query(start.googleUrl()).get("state"), null, start.stateCookie());

        assertTrue(target.startsWith("http://localhost:5173/auth/google/callback#code="), target);
        assertTrue(service.complete(null, null, "access_denied", start.stateCookie())
                .startsWith("http://localhost:5173/auth/google/callback#error=cancelled"));
        assertEquals("http://localhost:5173/auth/google/callback#error=not_configured&role=CANDIDATE&mode=signin",
                service.notConfiguredRedirect(null, null, "http://localhost:5173"));
    }

    @Test
    void anyOtherWebAppFinishesInFrontendUrlInstead() {
        GoogleOAuthService.Start start = service.start("CANDIDATE", "signin", null, "https://evil.example");

        assertTrue(service.complete(null, null, "access_denied", start.stateCookie())
                .startsWith("http://localhost:5190/auth/google/callback#error=cancelled"));
        GoogleOAuthSettings allowed = settings("client-123", "client-secret");
        // Exact origins only: a pattern in the list lets nothing through.
        assertEquals("http://localhost:5190", allowed.frontendFor("https://shop.example.com"));
        assertEquals("http://localhost:5190", allowed.frontendFor("https://*.example.com"));
        assertEquals("http://localhost:5190", allowed.frontendFor(null));
        // Compared without case or a trailing slash, and answered as configured.
        assertEquals("https://app.snaphire.test", allowed.frontendFor("HTTPS://APP.SNAPHIRE.TEST/"));
        assertEquals("http://localhost:5190", allowed.frontendFor("http://localhost:5190/"));
    }

    @Test
    void theRoundTripStaysOnTheAddressRegisteredWithGoogle() {
        GoogleOAuthSettings standard = settings("client-123", "client-secret");
        assertEquals("http://localhost:8080/api/v1/auth/google/authorize", standard.startUrl());
        assertEquals("/api/v1/auth/google", standard.stateCookiePath());

        GoogleOAuthSettings port5000 = new GoogleOAuthSettings("client-123", "client-secret",
                " http://localhost:5000/auth/google/callback ", "http://localhost:5173", "",
                "https://accounts.example.test/auth", TOKEN_URI, "https://keys.example.test/jwks");
        assertEquals("http://localhost:5000/auth/google/callback", port5000.redirectUri());
        assertEquals("http://localhost:5000/auth/google/authorize", port5000.startUrl());
        assertEquals("/auth/google", port5000.stateCookiePath());
        GoogleOAuthService service5000 = new GoogleOAuthService(port5000, verifier, authService, mongoTemplate,
                RestClient.create(), SECRET);
        assertEquals("http://localhost:5000/auth/google/callback",
                query(service5000.start("CANDIDATE", "signin", null, null).googleUrl()).get("redirect_uri"));

        // A malformed address does not stop auth-service from starting.
        GoogleOAuthSettings broken = new GoogleOAuthSettings("client-123", "client-secret", "not a url", "http://localhost:5173",
                "", "https://accounts.example.test/auth", TOKEN_URI, "https://keys.example.test/jwks");
        assertEquals("/api/v1/auth/google", broken.stateCookiePath());
    }

    @Test
    void theOneTimeCodeBecomesTheSession() {
        GoogleSignInHandoff handoff = GoogleSignInHandoff.builder().userId("user-7").newAccount(true)
                .firstName("Kiran").lastName("Shah").mode("signup").returnTo("/candidate/jobs")
                .expiresAt(Instant.now().plusSeconds(60)).build();
        when(mongoTemplate.findAndRemove(any(Query.class), eq(GoogleSignInHandoff.class))).thenReturn(handoff);
        when(authService.issueSession("user-7")).thenReturn(AuthResponse.builder().accessToken("access")
                .refreshToken("refresh").user(UserResponse.builder().id("user-7").build()).build());

        AuthResponse session = service.exchange("one-time-code");

        assertEquals("access", session.getAccessToken());
        assertEquals(Boolean.TRUE, session.getNewAccount());
        assertEquals("Kiran", session.getFirstName());
        assertEquals("signup", session.getMode());
        assertEquals("/candidate/jobs", session.getReturnTo());
    }

    @Test
    void anUnknownUsedOrExpiredCodeIsRefused() {
        when(mongoTemplate.findAndRemove(any(Query.class), eq(GoogleSignInHandoff.class)))
                .thenReturn(null)
                .thenReturn(GoogleSignInHandoff.builder().userId("user-7").expiresAt(Instant.now().minusSeconds(1)).build());

        assertThrows(InvalidGoogleTokenException.class, () -> service.exchange("used-code"));
        assertThrows(InvalidGoogleTokenException.class, () -> service.exchange("expired-code"));
        verify(authService, never()).issueSession(any());
    }
}
