package com.snaphirepro.auth.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * "Sign in with Google" settings (application.yml {@code auth.google.*}). Google sign-in is on only
 * when both the OAuth client ID and secret are set; the three Google endpoints only change in tests.
 */
@Component
public class GoogleOAuthSettings {

    private static final String DEFAULT_REDIRECT_URI = "http://localhost:8080/api/v1/auth/google/callback";

    private final String clientId;
    private final String clientSecret;
    private final String redirectUri;
    /** Where the button sends the browser: the .../authorize beside the redirect URI's .../callback. */
    private final String startUrl;
    /** The state cookie's path: the redirect URI's folder, so it reaches the callback and nothing else. */
    private final String stateCookiePath;
    private final String frontendUrl;
    /** Web app origins a sign-in may finish in: lower-cased origin -> as configured. */
    private final Map<String, String> frontendOrigins = new LinkedHashMap<>();
    private final String authorizationUri;
    private final String tokenUri;
    private final String jwkSetUri;

    public GoogleOAuthSettings(
            @Value("${auth.google.client-id:}") String clientId,
            @Value("${auth.google.client-secret:}") String clientSecret,
            @Value("${auth.google.redirect-uri:http://localhost:8080/api/v1/auth/google/callback}") String redirectUri,
            @Value("${auth.google.frontend-url:http://localhost:5173}") String frontendUrl,
            @Value("${auth.google.frontend-origins:}") String frontendOrigins,
            @Value("${auth.google.authorization-uri:https://accounts.google.com/o/oauth2/v2/auth}") String authorizationUri,
            @Value("${auth.google.token-uri:https://oauth2.googleapis.com/token}") String tokenUri,
            @Value("${auth.google.jwk-set-uri:https://www.googleapis.com/oauth2/v3/certs}") String jwkSetUri) {
        this.clientId = clientId == null ? "" : clientId.trim();
        this.clientSecret = clientSecret == null ? "" : clientSecret.trim();
        this.redirectUri = redirectUri.trim();
        // The sign-in starts beside the redirect URI, so the browser's whole round trip (and the state
        // cookie) stays on the one address registered with Google, whatever its host or port.
        URI redirect = parseRedirect(this.redirectUri);
        String folder = redirect.getPath().substring(0, Math.max(0, redirect.getPath().lastIndexOf('/')));
        this.stateCookiePath = folder.isEmpty() ? "/" : folder;
        this.startUrl = redirect.getScheme() + "://" + redirect.getRawAuthority() + folder + "/authorize";
        this.frontendUrl = withoutTrailingSlash(frontendUrl.trim());
        this.frontendOrigins.put(this.frontendUrl.toLowerCase(Locale.ROOT), this.frontendUrl);
        for (String origin : (frontendOrigins == null ? "" : frontendOrigins).split(",")) {
            String exact = withoutTrailingSlash(origin.trim());
            // Exact origins only: a pattern must never let a sign-in hand its one-time code to any site.
            if (!exact.isEmpty() && !exact.contains("*")) {
                this.frontendOrigins.putIfAbsent(exact.toLowerCase(Locale.ROOT), exact);
            }
        }
        this.authorizationUri = authorizationUri;
        this.tokenUri = tokenUri;
        this.jwkSetUri = jwkSetUri;
    }

    public boolean isConfigured() {
        return StringUtils.hasText(clientId) && StringUtils.hasText(clientSecret);
    }

    public String clientId() { return clientId; }
    public String clientSecret() { return clientSecret; }
    public String redirectUri() { return redirectUri; }
    public String startUrl() { return startUrl; }
    public String stateCookiePath() { return stateCookiePath; }
    public String frontendUrl() { return frontendUrl; }

    /**
     * The web app a sign-in finishes in: the one the button was clicked on when it is one of ours
     * (FRONTEND_URL or an origin in CORS_ALLOWED_ORIGINS), otherwise FRONTEND_URL. Never anything
     * else: the browser arrives there with a one-time code that opens the account.
     */
    public String frontendFor(String origin) {
        if (origin == null || origin.isBlank()) {
            return frontendUrl;
        }
        return frontendOrigins.getOrDefault(withoutTrailingSlash(origin.trim()).toLowerCase(Locale.ROOT), frontendUrl);
    }
    public String authorizationUri() { return authorizationUri; }
    public String tokenUri() { return tokenUri; }
    public String jwkSetUri() { return jwkSetUri; }

    /** A malformed GOOGLE_REDIRECT_URI must not stop auth-service (email login included) from starting. */
    private static URI parseRedirect(String value) {
        try {
            URI uri = URI.create(value);
            if (uri.getScheme() != null && uri.getRawAuthority() != null && uri.getPath() != null) {
                return uri;
            }
        } catch (IllegalArgumentException ignored) {
            // fall through to the default; Google itself will refuse the malformed address
        }
        return URI.create(DEFAULT_REDIRECT_URI);
    }

    private static String withoutTrailingSlash(String value) {
        return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
    }
}
