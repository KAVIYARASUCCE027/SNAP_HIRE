package com.snaphirepro.resume.security;

import io.jsonwebtoken.Jwts;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;

/**
 * Mints a short-lived internal token this service uses to call other services (ats-service) when
 * there is no end-user request to forward a token from — e.g. from an {@code @Async} background
 * worker. An encrypted JWT under the key every service derives from the shared {@code jwt.secret}
 * (see {@link JweKeys}), `sub: "system:resume-service"`, `role: ADMIN` — the role every downstream authorization check in
 * this codebase already treats as a trusted internal caller.
 */
@Component
public class SystemTokenService {

    private static final Duration TTL = Duration.ofSeconds(60);

    private final SecretKey secretKey;

    public SystemTokenService(@Value("${jwt.secret}") String secret) {
        this.secretKey = JweKeys.fromSecret(secret);
    }

    public String mint() {
        Instant now = Instant.now();
        return Jwts.builder()
                .subject("system:resume-service")
                .claim("role", "ADMIN")
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(TTL)))
                .encryptWith(secretKey, Jwts.ENC.A256GCM)
                .compact();
    }
}
