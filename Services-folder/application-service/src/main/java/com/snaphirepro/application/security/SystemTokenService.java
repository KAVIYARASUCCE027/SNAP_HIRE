package com.snaphirepro.application.security;

import io.jsonwebtoken.Jwts;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;

/**
 * Mints a short-lived internal token for the few calls this service makes on its own behalf
 * rather than for the user in the current request. When a candidate applies, the candidate's
 * token can't see who owns the job (job-service shows recruiterId only to the owner and admins)
 * or read the applicant's summary (user-service gives it only to recruiters and admins), yet both
 * are needed to tell the recruiter about the new application.
 *
 * Same shape as assessment-service's and resume-service's SystemTokenService: an encrypted JWT
 * (see {@link JweKeys}) with {@code sub: "system:application-service"}, {@code role: ADMIN} (the
 * role downstream checks already treat as a trusted internal caller), valid for 60 seconds.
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
                .subject("system:application-service")
                .claim("role", "ADMIN")
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(TTL)))
                .encryptWith(secretKey, Jwts.ENC.A256GCM)
                .compact();
    }
}
