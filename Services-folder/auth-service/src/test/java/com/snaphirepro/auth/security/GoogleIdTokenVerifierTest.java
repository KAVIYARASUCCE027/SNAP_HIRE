package com.snaphirepro.auth.security;

import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.snaphirepro.auth.exception.GoogleSignInUnavailableException;
import com.snaphirepro.auth.exception.InvalidGoogleTokenException;
import com.snaphirepro.auth.security.GoogleIdTokenVerifier.GoogleIdentity;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The checks Google says an ID token must pass, against tokens signed with a local key that
 * stands in for Google's published one.
 */
class GoogleIdTokenVerifierTest {

    private static final String CLIENT_ID = "1234567890-snaphire.apps.googleusercontent.com";
    private static KeyPair googleKey;
    private static KeyPair otherKey;

    @BeforeAll
    static void keys() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        googleKey = generator.generateKeyPair();
        otherKey = generator.generateKeyPair();
    }

    private static GoogleIdTokenVerifier verifier() {
        return new GoogleIdTokenVerifier(List.of(CLIENT_ID),
                NimbusJwtDecoder.withPublicKey((RSAPublicKey) googleKey.getPublic()).build());
    }

    private static String token(KeyPair key, Consumer<JWTClaimsSet.Builder> changes) throws Exception {
        Instant now = Instant.now();
        JWTClaimsSet.Builder claims = new JWTClaimsSet.Builder()
                .issuer("https://accounts.google.com")
                .audience(CLIENT_ID)
                .subject("google-sub-1")
                .claim("email", "priya.nair@gmail.com")
                .claim("email_verified", true)
                .claim("given_name", "Priya")
                .claim("family_name", "Nair")
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plusSeconds(3600)));
        changes.accept(claims);
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).type(JOSEObjectType.JWT).build(), claims.build());
        jwt.sign(new RSASSASigner(key.getPrivate()));
        return jwt.serialize();
    }

    @Test
    void aGenuineTokenForThisAppGivesWhoTheyAre() throws Exception {
        GoogleIdentity identity = verifier().verify(token(googleKey, claims -> { }));

        assertEquals(new GoogleIdentity("google-sub-1", "priya.nair@gmail.com", true, "Priya", "Nair"), identity);
    }

    @Test
    void theShortIssuerFormIsAcceptedToo() throws Exception {
        assertEquals("google-sub-1", verifier().verify(token(googleKey, claims -> claims.issuer("accounts.google.com"))).subject());
    }

    @Test
    void aTokenIssuedForAnotherAppIsRejected() throws Exception {
        String forOtherApp = token(googleKey, claims -> claims.audience("someone-elses-app.apps.googleusercontent.com"));

        assertThrows(InvalidGoogleTokenException.class, () -> verifier().verify(forOtherApp));
    }

    @Test
    void aTokenNotIssuedByGoogleIsRejected() throws Exception {
        String notGoogle = token(googleKey, claims -> claims.issuer("https://evil.example.com"));

        assertThrows(InvalidGoogleTokenException.class, () -> verifier().verify(notGoogle));
    }

    @Test
    void anExpiredTokenIsRejected() throws Exception {
        String expired = token(googleKey, claims -> claims.expirationTime(Date.from(Instant.now().minusSeconds(600))));

        assertThrows(InvalidGoogleTokenException.class, () -> verifier().verify(expired));
    }

    @Test
    void aTokenSignedWithAnyOtherKeyIsRejected() throws Exception {
        String forged = token(otherKey, claims -> { });

        assertThrows(InvalidGoogleTokenException.class, () -> verifier().verify(forged));
    }

    @Test
    void anUnverifiedEmailIsReportedAsSuch() throws Exception {
        assertFalse(verifier().verify(token(googleKey, claims -> claims.claim("email_verified", false))).emailVerified());
    }

    @Test
    void withoutAClientIdGoogleSignInIsOff() {
        GoogleIdTokenVerifier off = new GoogleIdTokenVerifier("", "https://www.googleapis.com/oauth2/v3/certs");

        assertFalse(off.isEnabled());
        assertThrows(GoogleSignInUnavailableException.class, () -> off.verify("anything"));
    }
}
