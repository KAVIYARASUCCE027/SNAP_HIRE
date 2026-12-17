package com.snaphirepro.auth.service;

import com.snaphirepro.auth.config.GoogleOAuthSettings;
import com.snaphirepro.auth.dto.AuthResponse;
import com.snaphirepro.auth.entity.GoogleSignInHandoff;
import com.snaphirepro.auth.entity.Role;
import com.snaphirepro.auth.exception.AccountDisabledException;
import com.snaphirepro.auth.exception.GoogleSignInRejectedException;
import com.snaphirepro.auth.exception.GoogleSignInUnavailableException;
import com.snaphirepro.auth.exception.InvalidGoogleTokenException;
import com.snaphirepro.auth.security.GoogleIdTokenVerifier;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.web.util.UriUtils;

import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.Map;
import java.util.Set;

/**
 * "Sign in with Google" as the OAuth 2.0 authorization-code flow (with PKCE), run entirely here:
 *
 *  1. {@link #start} — the "Continue with Google" button sends the browser to this service, which
 *     sends it on to Google's account chooser with a random {@code state} and PKCE challenge. Both
 *     ride in a short-lived signed cookie, which ties Google's answer to this browser.
 *  2. {@link #complete} — Google sends the browser back with a code. This service checks the state,
 *     trades the code (with the client secret and PKCE verifier) for Google's ID token, verifies it,
 *     and finds or creates the account.
 *  3. Tokens never go into a URL: the browser is sent to the web app's /auth/google/callback page
 *     with a one-time code in the fragment, which {@link #exchange} turns into the session.
 */
@Slf4j
@Service
public class GoogleOAuthService {

    public static final String STATE_COOKIE = "google_oauth";
    public static final Duration STATE_TTL = Duration.ofMinutes(10);
    static final Duration HANDOFF_TTL = Duration.ofMinutes(2);
    private static final Set<String> MODES = Set.of("signin", "signup");
    private static final SecureRandom RANDOM = new SecureRandom();

    /** The sign-in this browser started, as carried in the state cookie; frontend: the web app to finish in. */
    record PendingSignIn(String state, String codeVerifier, Role role, String mode, String returnTo, String frontend) {
    }

    /** Where to send the browser to start, and the state cookie to set on the way. */
    public record Start(String googleUrl, String stateCookie) {
    }

    private final GoogleOAuthSettings settings;
    private final GoogleIdTokenVerifier verifier;
    private final AuthService authService;
    private final MongoTemplate mongoTemplate;
    private final RestClient restClient;
    private final SecretKey stateKey;

    @Autowired
    public GoogleOAuthService(GoogleOAuthSettings settings, GoogleIdTokenVerifier verifier, AuthService authService,
                              MongoTemplate mongoTemplate, @Value("${jwt.secret}") String jwtSecret) {
        this(settings, verifier, authService, mongoTemplate, googleClient(), jwtSecret);
    }

    GoogleOAuthService(GoogleOAuthSettings settings, GoogleIdTokenVerifier verifier, AuthService authService,
                       MongoTemplate mongoTemplate, RestClient restClient, String jwtSecret) {
        this.settings = settings;
        this.verifier = verifier;
        this.authService = authService;
        this.mongoTemplate = mongoTemplate;
        this.restClient = restClient;
        // Its own key, derived from the shared secret: a state cookie must never pass as an access token.
        this.stateKey = Keys.hmacShaKeyFor(hmac(jwtSecret, "snaphire google-oauth state"));
    }

    public boolean isEnabled() {
        return settings.isConfigured();
    }

    /** Where the button sends the browser: beside the redirect URI registered with Google. */
    public String startUrl() {
        return settings.startUrl();
    }

    /** The state cookie's path, so it is sent to the callback (and only there). */
    public String stateCookiePath() {
        return settings.stateCookiePath();
    }

    /** originParam: the web app the button was clicked on, to come back to (if it is one of ours). */
    public Start start(String roleParam, String modeParam, String returnToParam, String originParam) {
        if (!isEnabled()) {
            throw new GoogleSignInUnavailableException("Sign in with Google is not set up on this server.");
        }
        String state = randomToken(32);
        String codeVerifier = randomToken(48);
        String cookie = Jwts.builder()
                .claim("state", state)
                .claim("verifier", codeVerifier)
                .claim("role", parseRole(roleParam).name())
                .claim("mode", parseMode(modeParam))
                .claim("returnTo", safeReturnTo(returnToParam))
                .claim("app", settings.frontendFor(originParam))
                .expiration(Date.from(Instant.now().plus(STATE_TTL)))
                .signWith(stateKey)
                .compact();
        String googleUrl = UriComponentsBuilder.fromUriString(settings.authorizationUri())
                .queryParam("client_id", settings.clientId())
                .queryParam("redirect_uri", settings.redirectUri())
                .queryParam("response_type", "code")
                .queryParam("scope", "openid email profile")
                .queryParam("state", state)
                .queryParam("code_challenge", sha256Base64Url(codeVerifier))
                .queryParam("code_challenge_method", "S256")
                .queryParam("prompt", "select_account")
                .encode()
                .build()
                .toUriString();
        return new Start(googleUrl, cookie);
    }

    /** Google's redirect back. Returns where in the web app to send the browser next. */
    public String complete(String code, String state, String error, String stateCookie) {
        PendingSignIn pending = readPending(stateCookie);
        if (error != null) {
            return toWebApp(pending, "error", "access_denied".equals(error) ? "cancelled" : "google_error");
        }
        if (pending == null || state == null
                || !MessageDigest.isEqual(state.getBytes(StandardCharsets.UTF_8), pending.state().getBytes(StandardCharsets.UTF_8))) {
            // No cookie (other browser, or it expired), or a state that is not the one we sent.
            return toWebApp(pending, "error", "expired");
        }
        if (code == null || code.isBlank()) {
            return toWebApp(pending, "error", "google_error");
        }
        try {
            GoogleIdTokenVerifier.GoogleIdentity identity = verifier.verify(fetchIdToken(code, pending.codeVerifier()));
            AuthService.GoogleAccount account = authService.findOrCreateGoogleUser(identity, pending.role());
            return toWebApp(pending, "code", saveHandoff(account, identity, pending));
        } catch (GoogleSignInRejectedException e) {
            return toWebApp(pending, "error", e.getReason());
        } catch (AccountDisabledException e) {
            return toWebApp(pending, "error", "account_disabled");
        } catch (InvalidGoogleTokenException | GoogleSignInUnavailableException | RestClientException e) {
            log.warn("Google sign-in failed: {}", e.getMessage());
            return toWebApp(pending, "error", "google_error");
        } catch (RuntimeException e) {
            log.error("Google sign-in failed unexpectedly", e);
            return toWebApp(pending, "error", "google_error");
        }
    }

    /** Where to send a browser that asked to start while Google sign-in is off. */
    public String notConfiguredRedirect(String roleParam, String modeParam, String originParam) {
        return toWebApp(new PendingSignIn("", "", parseRole(roleParam), parseMode(modeParam), null,
                settings.frontendFor(originParam)), "error", "not_configured");
    }

    /** The web app trades the one-time code from /auth/google/callback for the session. */
    public AuthResponse exchange(String code) {
        GoogleSignInHandoff handoff = mongoTemplate.findAndRemove(
                Query.query(Criteria.where("codeHash").is(sha256Base64Url(code))), GoogleSignInHandoff.class);
        if (handoff == null || handoff.getExpiresAt().isBefore(Instant.now())) {
            throw new InvalidGoogleTokenException("This Google sign-in has expired. Please try again.");
        }
        AuthResponse session = authService.issueSession(handoff.getUserId());
        session.setNewAccount(handoff.isNewAccount());
        session.setFirstName(handoff.getFirstName());
        session.setLastName(handoff.getLastName());
        session.setMode(handoff.getMode());
        session.setReturnTo(handoff.getReturnTo());
        return session;
    }

    // ------------------------------------------------------------------

    private String fetchIdToken(String code, String codeVerifier) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "authorization_code");
        form.add("code", code);
        form.add("client_id", settings.clientId());
        form.add("client_secret", settings.clientSecret());
        form.add("redirect_uri", settings.redirectUri());
        form.add("code_verifier", codeVerifier);
        Map<?, ?> response = restClient.post()
                .uri(settings.tokenUri())
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(Map.class);
        Object idToken = response != null ? response.get("id_token") : null;
        if (!(idToken instanceof String token) || token.isBlank()) {
            throw new InvalidGoogleTokenException("Google did not return an ID token.");
        }
        return token;
    }

    private String saveHandoff(AuthService.GoogleAccount account, GoogleIdTokenVerifier.GoogleIdentity identity, PendingSignIn pending) {
        String code = randomToken(32);
        mongoTemplate.insert(GoogleSignInHandoff.builder()
                .codeHash(sha256Base64Url(code))
                .userId(account.user().getId())
                .newAccount(account.created())
                .firstName(identity.givenName())
                .lastName(identity.familyName())
                .mode(pending.mode())
                .returnTo(pending.returnTo())
                .expiresAt(Instant.now().plus(HANDOFF_TTL))
                .build());
        return code;
    }

    PendingSignIn readPending(String stateCookie) {
        if (stateCookie == null || stateCookie.isBlank()) {
            return null;
        }
        try {
            Claims claims = Jwts.parser().verifyWith(stateKey).build().parseSignedClaims(stateCookie).getPayload();
            return new PendingSignIn(claims.get("state", String.class), claims.get("verifier", String.class),
                    parseRole(claims.get("role", String.class)), parseMode(claims.get("mode", String.class)),
                    safeReturnTo(claims.get("returnTo", String.class)),
                    // Checked against the list again: the setting may have changed since.
                    settings.frontendFor(claims.get("app", String.class)));
        } catch (io.jsonwebtoken.JwtException | IllegalArgumentException e) {
            return null;
        }
    }

    private String toWebApp(PendingSignIn pending, String key, String value) {
        Role role = pending != null ? pending.role() : Role.CANDIDATE;
        String mode = pending != null ? pending.mode() : "signin";
        String frontend = pending != null ? pending.frontend() : settings.frontendUrl();
        return frontend + "/auth/google/callback#" + key + "=" + UriUtils.encode(value, StandardCharsets.UTF_8)
                + "&role=" + role.name() + "&mode=" + mode;
    }

    static Role parseRole(String role) {
        return "RECRUITER".equalsIgnoreCase(role) ? Role.RECRUITER : Role.CANDIDATE;
    }

    static String parseMode(String mode) {
        return mode != null && MODES.contains(mode) ? mode : "signin";
    }

    /** Only a path inside the web app — never another site (an open redirect). */
    static String safeReturnTo(String returnTo) {
        return returnTo != null && returnTo.startsWith("/") && !returnTo.startsWith("//")
                && !returnTo.contains("\\") && returnTo.length() <= 300 ? returnTo : null;
    }

    private static String randomToken(int bytes) {
        byte[] value = new byte[bytes];
        RANDOM.nextBytes(value);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
    }

    static String sha256Base64Url(String value) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.US_ASCII));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static byte[] hmac(String secret, String label) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return mac.doFinal(label.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static RestClient googleClient() {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(5));
        requestFactory.setReadTimeout(Duration.ofSeconds(10));
        return RestClient.builder().requestFactory(requestFactory).build();
    }
}
