package com.snaphirepro.auth.security;

import com.snaphirepro.auth.config.GoogleOAuthSettings;
import com.snaphirepro.auth.exception.GoogleSignInUnavailableException;
import com.snaphirepro.auth.exception.InvalidGoogleTokenException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;
import java.util.Set;

/**
 * Checks the ID token Google returns for "Sign in with Google", the way Google documents it: signed
 * by one of Google's published keys, issued by accounts.google.com, meant for this app's OAuth
 * client ID, and not expired. Only then are its claims trusted.
 *
 * Off (every call refused) until {@code auth.google.client-id} is set — there is no client ID to
 * check the audience against before that, and accepting any Google token would let a token minted
 * for some other app sign in here.
 */
@Component
public class GoogleIdTokenVerifier {

    /** Google issues ID tokens under either form of its issuer. */
    static final Set<String> GOOGLE_ISSUERS = Set.of("https://accounts.google.com", "accounts.google.com");

    /** What a verified Google ID token says about the person. */
    public record GoogleIdentity(String subject, String email, boolean emailVerified, String givenName, String familyName) {
    }

    private final List<String> clientIds;
    private final NimbusJwtDecoder decoder;

    @Autowired
    public GoogleIdTokenVerifier(GoogleOAuthSettings settings) {
        this(settings.clientId(), settings.jwkSetUri());
    }

    GoogleIdTokenVerifier(String clientIds, String jwkSetUri) {
        // Google's keys are fetched (and cached) on first use, so a server without internet still starts.
        this(parseClientIds(clientIds), NimbusJwtDecoder.withJwkSetUri(jwkSetUri).build());
    }

    /** Tests pass a decoder that already holds the signing key. */
    GoogleIdTokenVerifier(List<String> clientIds, NimbusJwtDecoder keyDecoder) {
        this.clientIds = List.copyOf(clientIds);
        if (this.clientIds.isEmpty()) {
            this.decoder = null;
            return;
        }
        keyDecoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                new JwtTimestampValidator(), this::validateIssuer, this::validateAudience));
        this.decoder = keyDecoder;
    }

    public boolean isEnabled() {
        return decoder != null;
    }

    public GoogleIdentity verify(String idToken) {
        if (decoder == null) {
            throw new GoogleSignInUnavailableException("Sign in with Google is not set up on this server.");
        }
        Jwt jwt;
        try {
            jwt = decoder.decode(idToken);
        } catch (BadJwtException e) {
            // Forged, tampered with, expired, or issued for a different app.
            throw new InvalidGoogleTokenException("We couldn't verify your Google sign-in. Please try again.", e);
        } catch (JwtException e) {
            // The token may be fine — Google's signing keys could not be fetched.
            throw new GoogleSignInUnavailableException("Google sign-in is unavailable right now. Please try again shortly.", e);
        }

        String email = jwt.getClaimAsString("email");
        if (email == null || email.isBlank() || jwt.getSubject() == null) {
            throw new InvalidGoogleTokenException("Your Google account did not share an email address.");
        }
        Object verified = jwt.getClaims().get("email_verified");
        return new GoogleIdentity(jwt.getSubject(), email,
                Boolean.TRUE.equals(verified) || "true".equals(verified),
                jwt.getClaimAsString("given_name"), jwt.getClaimAsString("family_name"));
    }

    private OAuth2TokenValidatorResult validateIssuer(Jwt jwt) {
        return GOOGLE_ISSUERS.contains(jwt.getClaimAsString(JwtClaimNames.ISS))
                ? OAuth2TokenValidatorResult.success()
                : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "The token was not issued by Google", null));
    }

    private OAuth2TokenValidatorResult validateAudience(Jwt jwt) {
        List<String> audience = jwt.getAudience();
        return audience != null && audience.stream().anyMatch(clientIds::contains)
                ? OAuth2TokenValidatorResult.success()
                : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "The token was issued for a different app", null));
    }

    private static List<String> parseClientIds(String clientIds) {
        return clientIds == null ? List.of()
                : Arrays.stream(clientIds.split(",")).map(String::trim).filter(id -> !id.isEmpty()).toList();
    }
}
