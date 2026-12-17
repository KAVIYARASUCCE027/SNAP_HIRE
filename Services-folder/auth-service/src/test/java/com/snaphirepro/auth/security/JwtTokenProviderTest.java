package com.snaphirepro.auth.security;

import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.*;

class JwtTokenProviderTest {

    private static final String SECRET = "test-only-jwt-secret-0123456789abcdef0123456789abcdef";

    private final JwtTokenProvider provider = new JwtTokenProvider(SECRET, 900);

    @Test
    void accessTokenIsAnEncryptedJweWhoseClaimsCannotBeRead() {
        String token = provider.generateAccessToken("user-1", "person@example.com", "CANDIDATE");

        String[] parts = token.split("\\.", -1);
        assertEquals(5, parts.length, "compact JWE: header.encryptedKey.iv.ciphertext.tag");
        assertEquals("", parts[1], "direct encryption carries no wrapped key");

        String header = new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8);
        assertTrue(header.contains("\"alg\":\"dir\""), header);
        assertTrue(header.contains("\"enc\":\"A256GCM\""), header);

        for (String part : parts) {
            String decoded = new String(Base64.getUrlDecoder().decode(part), StandardCharsets.ISO_8859_1);
            assertFalse(decoded.contains("person@example.com"), "the email must not be readable");
            assertFalse(decoded.contains("CANDIDATE"), "the role must not be readable");
        }
    }

    @Test
    void tokenDecryptsBackToTheSameClaims() {
        String token = provider.generateAccessToken("user-1", "person@example.com", "RECRUITER");

        assertTrue(provider.validateToken(token));
        assertEquals("user-1", provider.getUserIdFromToken(token));

        var claims = Jwts.parser().decryptWith(JweKeys.fromSecret(SECRET)).build()
                .parseEncryptedClaims(token).getPayload();
        assertEquals("person@example.com", claims.get("email", String.class));
        assertEquals("RECRUITER", claims.get("role", String.class));
        assertEquals(900, (claims.getExpiration().getTime() - claims.getIssuedAt().getTime()) / 1000);
    }

    @Test
    void alteredTokenIsRejected() {
        String token = provider.generateAccessToken("user-1", "person@example.com", "CANDIDATE");
        String[] parts = token.split("\\.", -1);
        char[] ciphertext = parts[3].toCharArray();
        ciphertext[0] = ciphertext[0] == 'A' ? 'B' : 'A';
        parts[3] = new String(ciphertext);

        assertFalse(provider.validateToken(String.join(".", parts)));
    }

    @Test
    void tokenFromAnotherSecretIsRejected() {
        String foreign = new JwtTokenProvider("another-secret-0123456789abcdef0123456789abcdef", 900)
                .generateAccessToken("user-1", "person@example.com", "ADMIN");

        assertFalse(provider.validateToken(foreign));
    }

    @Test
    void expiredTokenIsRejected() {
        String expired = new JwtTokenProvider(SECRET, -1).generateAccessToken("user-1", "person@example.com", "CANDIDATE");

        assertFalse(provider.validateToken(expired));
    }

    @Test
    void signedButUnencryptedTokenIsRejected() {
        String signedOnly = Jwts.builder().subject("user-1").claim("role", "ADMIN")
                .signWith(io.jsonwebtoken.security.Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8)))
                .compact();

        assertFalse(provider.validateToken(signedOnly));
    }

    @Test
    void shortSecretIsRefusedAtStartup() {
        assertThrows(IllegalArgumentException.class, () -> new JwtTokenProvider("too-short", 900));
    }
}
