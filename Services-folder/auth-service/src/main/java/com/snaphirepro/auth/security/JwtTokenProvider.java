package com.snaphirepro.auth.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.util.Date;

@Component
public class JwtTokenProvider {

    private final SecretKey secretKey;
    private final long accessTokenExpiryMs;

    public JwtTokenProvider(
            @Value("${jwt.secret}") String secret,
            @Value("${jwt.access-token-expiry}") long accessTokenExpirySeconds) {
        this.secretKey = JweKeys.fromSecret(secret);
        this.accessTokenExpiryMs = accessTokenExpirySeconds * 1000L;
    }

    public String generateAccessToken(String userId, String email, String role) {
        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + accessTokenExpiryMs);

        return Jwts.builder()
                .subject(userId)
                .claim("email", email)
                .claim("role", role)
                .issuedAt(now)
                .expiration(expiryDate)
                .encryptWith(secretKey, Jwts.ENC.A256GCM)
                .compact();
    }

    public boolean validateToken(String token) {
        try {
            Jwts.parser().decryptWith(secretKey).build().parseEncryptedClaims(token);
            return true;
        } catch (JwtException | IllegalArgumentException e) {
            return false;
        }
    }

    public String getUserIdFromToken(String token) {
        Claims claims = Jwts.parser()
                .decryptWith(secretKey)
                .build()
                .parseEncryptedClaims(token)
                .getPayload();
        return claims.getSubject();
    }
}
