package com.snaphirepro.auth.controller;

import com.snaphirepro.auth.dto.AuthResponse;
import com.snaphirepro.auth.dto.GoogleExchangeRequest;
import com.snaphirepro.auth.dto.LoginRequest;
import com.snaphirepro.auth.dto.RegisterRequest;
import com.snaphirepro.auth.dto.UserResponse;
import com.snaphirepro.auth.exception.TokenException;
import com.snaphirepro.auth.service.AuthService;
import com.snaphirepro.auth.service.GoogleOAuthService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.util.WebUtils;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final GoogleOAuthService googleOAuthService;

    @Value("${jwt.refresh-token-expiry}")
    private int refreshTokenExpirySeconds;

    /** Must be true whenever the API is served over HTTPS (production). */
    @Value("${auth.cookie.secure:false}")
    private boolean cookieSecure;

    /** Lax suits a frontend on the same site as the API; cross-site needs None (with secure=true). */
    @Value("${auth.cookie.same-site:Lax}")
    private String cookieSameSite;

    private static final String REFRESH_TOKEN_COOKIE_NAME = "refresh_token";
    private static final String REFRESH_TOKEN_COOKIE_PATH = "/api/v1/auth";

    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request, HttpServletResponse response) {
        AuthResponse authResponse = authService.register(request);
        setRefreshTokenCookie(response, authResponse.getRefreshToken());
        return new ResponseEntity<>(authResponse, HttpStatus.CREATED);
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request, HttpServletResponse response) {
        AuthResponse authResponse = authService.login(request);
        setRefreshTokenCookie(response, authResponse.getRefreshToken());
        return ResponseEntity.ok(authResponse);
    }

    // ---- Sign in with Google (see GoogleOAuthService) ------------------------------------------

    /**
     * Whether the "Continue with Google" button can be used yet (client ID and secret are set), and
     * where it starts: beside the redirect URI registered with Google (it may be another port).
     */
    @GetMapping("/google/config")
    public ResponseEntity<Map<String, Object>> googleConfig() {
        Map<String, Object> config = new LinkedHashMap<>();
        config.put("enabled", googleOAuthService.isEnabled());
        config.put("startUrl", googleOAuthService.startUrl());
        return ResponseEntity.ok(config);
    }

    /** The button's target: off to Google's account chooser, with the state cookie set on the way. */
    @GetMapping("/google/authorize")
    public ResponseEntity<Void> googleAuthorize(@RequestParam(required = false) String role,
                                                @RequestParam(required = false) String mode,
                                                @RequestParam(required = false) String returnTo,
                                                @RequestParam(required = false) String origin,
                                                HttpServletResponse response) {
        if (!googleOAuthService.isEnabled()) {
            return redirect(googleOAuthService.notConfiguredRedirect(role, mode, origin));
        }
        GoogleOAuthService.Start start = googleOAuthService.start(role, mode, returnTo, origin);
        writeGoogleStateCookie(response, start.stateCookie(), GoogleOAuthService.STATE_TTL.toSeconds());
        return redirect(start.googleUrl());
    }

    /** Google sends the browser back here; it goes on to the web app's /auth/google/callback page. */
    @GetMapping("/google/callback")
    public ResponseEntity<Void> googleCallback(@RequestParam(required = false) String code,
                                               @RequestParam(required = false) String state,
                                               @RequestParam(required = false) String error,
                                               HttpServletRequest request, HttpServletResponse response) {
        Cookie stateCookie = WebUtils.getCookie(request, GoogleOAuthService.STATE_COOKIE);
        writeGoogleStateCookie(response, "", 0); // single use
        return redirect(googleOAuthService.complete(code, state, error, stateCookie != null ? stateCookie.getValue() : null));
    }

    /** The web app trades the one-time code from that page for the session, like a login. */
    @PostMapping("/google/exchange")
    public ResponseEntity<AuthResponse> googleExchange(@Valid @RequestBody GoogleExchangeRequest request, HttpServletResponse response) {
        AuthResponse authResponse = googleOAuthService.exchange(request.getCode());
        setRefreshTokenCookie(response, authResponse.getRefreshToken());
        return ResponseEntity.ok(authResponse);
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(HttpServletRequest request, HttpServletResponse response) {
        String refreshToken = getRefreshTokenFromCookie(request);
        if (refreshToken == null) {
            throw new TokenException("Refresh token is missing");
        }

        AuthResponse authResponse = authService.refresh(refreshToken);
        setRefreshTokenCookie(response, authResponse.getRefreshToken());
        return ResponseEntity.ok(authResponse);
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request, HttpServletResponse response) {
        String refreshToken = getRefreshTokenFromCookie(request);
        if (refreshToken != null) {
            authService.logout(refreshToken);
        }
        clearRefreshTokenCookie(response);
        return ResponseEntity.ok().build();
    }

    @GetMapping("/me")
    public ResponseEntity<UserResponse> getCurrentUser(@AuthenticationPrincipal String userId) {
        if (userId == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        UserResponse response = authService.getCurrentUser(userId);
        return ResponseEntity.ok(response);
    }

    private void setRefreshTokenCookie(HttpServletResponse response, String refreshToken) {
        writeRefreshTokenCookie(response, refreshToken, refreshTokenExpirySeconds);
    }

    private void clearRefreshTokenCookie(HttpServletResponse response) {
        writeRefreshTokenCookie(response, "", 0);
    }

    private void writeRefreshTokenCookie(HttpServletResponse response, String value, long maxAgeSeconds) {
        // ResponseCookie rather than jakarta.servlet.http.Cookie: the servlet API cannot set
        // SameSite, and Secure is driven by configuration instead of being hardcoded to false.
        ResponseCookie cookie = ResponseCookie.from(REFRESH_TOKEN_COOKIE_NAME, value)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite(cookieSameSite)
                .path(REFRESH_TOKEN_COOKIE_PATH)
                .maxAge(maxAgeSeconds)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private void writeGoogleStateCookie(HttpServletResponse response, String value, long maxAgeSeconds) {
        // Always Lax: Google's redirect back is a top-level navigation from accounts.google.com,
        // which a Strict cookie would not accompany.
        ResponseCookie cookie = ResponseCookie.from(GoogleOAuthService.STATE_COOKIE, value)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path(googleOAuthService.stateCookiePath())
                .maxAge(maxAgeSeconds)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private static ResponseEntity<Void> redirect(String location) {
        return ResponseEntity.status(HttpStatus.FOUND).location(URI.create(location)).build();
    }

    private String getRefreshTokenFromCookie(HttpServletRequest request) {
        Cookie cookie = WebUtils.getCookie(request, REFRESH_TOKEN_COOKIE_NAME);
        return cookie != null ? cookie.getValue() : null;
    }
}
