package com.snaphirepro.gateway;

import com.snaphirepro.gateway.filter.CorrelationIdFilter;
import com.snaphirepro.gateway.security.JweKeys;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.reactive.server.WebTestClient;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class GatewayApplicationTests {

    @Autowired
    private WebTestClient webClient;

    @Value("${jwt.secret}")
    private String jwtSecret;

    @Test
    void testActuatorHealthEndpoint() {
        webClient.get().uri("/actuator/health")
                .exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.status").isEqualTo("UP");
    }

    @Test
    void testUnknownRouteWithoutTokenReturns401() {
        webClient.get().uri("/api/v1/unknown")
                .exchange()
                .expectStatus().isUnauthorized()
                .expectBody()
                .jsonPath("$.code").isEqualTo("UNAUTHORIZED");
    }

    @Test
    void testMissingTokenOnProtectedEndpointReturns401() {
        webClient.get().uri("/api/v1/users/123")
                .exchange()
                .expectStatus().isUnauthorized()
                .expectBody()
                .jsonPath("$.code").isEqualTo("UNAUTHORIZED")
                .jsonPath("$.status").isEqualTo(401)
                .jsonPath("$.traceId").isNotEmpty();
    }
    
    @Test
    void testInvalidTokenReturns401() {
        webClient.get().uri("/api/v1/users/123")
                .header("Authorization", "Bearer invalid-token-string")
                .exchange()
                .expectStatus().isUnauthorized()
                .expectBody()
                .jsonPath("$.code").isEqualTo("UNAUTHORIZED");
    }

    @Test
    void testSignedButUnencryptedTokenReturns401() {
        // The old token format (HS512-signed, readable claims) with the right secret: still refused,
        // because every token must now be an encrypted JWE.
        String signedOnly = Jwts.builder()
                .subject("123")
                .claim("role", "ADMIN")
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + 60000))
                .signWith(Keys.hmacShaKeyFor(jwtSecret.getBytes(StandardCharsets.UTF_8)))
                .compact();
        webClient.get().uri("/api/v1/users/123")
                .header("Authorization", "Bearer " + signedOnly)
                .exchange()
                .expectStatus().isUnauthorized()
                .expectBody()
                .jsonPath("$.code").isEqualTo("UNAUTHORIZED");
    }

    @Test
    void testTokenEncryptedWithAnotherSecretReturns401() {
        String foreign = Jwts.builder()
                .subject("123")
                .claim("role", "ADMIN")
                .expiration(new Date(System.currentTimeMillis() + 60000))
                .encryptWith(JweKeys.fromSecret("some-other-secret-0123456789abcdef0123456789"), Jwts.ENC.A256GCM)
                .compact();
        webClient.get().uri("/api/v1/users/123")
                .header("Authorization", "Bearer " + foreign)
                .exchange()
                .expectStatus().isUnauthorized();
    }

    @Test
    void testValidTokenOnProtectedEndpointReturns503IfDownstreamDown() {
        String token = generateTestToken("123", "test@example.com", "CANDIDATE");
        // It successfully authenticates, gets routed to user-service, which isn't running -> 503
        webClient.get().uri("/api/v1/users/123")
                .header("Authorization", "Bearer " + token)
                .exchange()
                .expectStatus().is5xxServerError()
                .expectBody()
                .jsonPath("$.code").isEqualTo("DOWNSTREAM_ERROR");
    }

    @Test
    void testCandidateRoleCannotAccessJobMutation() {
        String token = generateTestToken("123", "test@example.com", "CANDIDATE");
        // Candidate POST to jobs -> 403
        webClient.post().uri("/api/v1/jobs")
                .header("Authorization", "Bearer " + token)
                .exchange()
                .expectStatus().isForbidden()
                .expectBody()
                .jsonPath("$.code").isEqualTo("FORBIDDEN");
    }

    @Test
    void testRecruiterRoleCanAccessJobMutation() {
        String token = generateTestToken("456", "recruiter@example.com", "RECRUITER");
        // Recruiter POST to jobs -> 503 (since auth succeeds but downstream job-service is down)
        webClient.post().uri("/api/v1/jobs")
                .header("Authorization", "Bearer " + token)
                .exchange()
                .expectStatus().is5xxServerError()
                .expectBody()
                .jsonPath("$.code").isEqualTo("DOWNSTREAM_ERROR");
    }
    
    @Test
    void testPublicGetJobsEndpoint() {
        // No token, GET jobs -> allowed -> 503
        webClient.get().uri("/api/v1/jobs")
                .exchange()
                .expectStatus().is5xxServerError()
                .expectBody()
                .jsonPath("$.code").isEqualTo("DOWNSTREAM_ERROR");
    }

    @Test
    void testGoogleSignInRoutesNeedNoToken() {
        // No token: each "Sign in with Google" step is let through to auth-service -> 503 (not running here)
        for (String path : new String[] {"/api/v1/auth/google/config", "/api/v1/auth/google/authorize?role=RECRUITER",
                "/api/v1/auth/google/callback?code=c&state=s",
                // the same trips at the path a Google client may have registered instead
                "/auth/google/authorize?role=RECRUITER", "/auth/google/callback?code=c&state=s"}) {
            webClient.get().uri(path)
                    .exchange()
                    .expectStatus().is5xxServerError()
                    .expectBody()
                    .jsonPath("$.code").isEqualTo("DOWNSTREAM_ERROR");
        }
        webClient.post().uri("/api/v1/auth/google/exchange")
                .header("Content-Type", "application/json")
                .bodyValue("{\"code\":\"one-time-code\"}")
                .exchange()
                .expectStatus().is5xxServerError()
                .expectBody()
                .jsonPath("$.code").isEqualTo("DOWNSTREAM_ERROR");
    }

    @Test
    void testCorrelationIdIsPreservedIfPresent() {
        String testId = "test-correlation-id-123";
        // Public route
        webClient.get().uri("/api/v1/jobs")
                .header(CorrelationIdFilter.CORRELATION_ID_HEADER, testId)
                .exchange()
                .expectHeader().valueEquals(CorrelationIdFilter.CORRELATION_ID_HEADER, testId);
    }

    @Test
    void testCorsHeadersForAllowedOrigin() {
        webClient.options().uri("/api/v1/auth/login")
                .header("Origin", "http://localhost:5173")
                .header("Access-Control-Request-Method", "POST")
                .exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("Access-Control-Allow-Origin", "http://localhost:5173")
                .expectHeader().valueEquals("Access-Control-Allow-Credentials", "true");
    }

    private String generateTestToken(String userId, String email, String role) {
        SecretKey key = JweKeys.fromSecret(jwtSecret);
        return Jwts.builder()
                .subject(userId)
                .claim("email", email)
                .claim("role", role)
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + 60000)) // 1 minute
                .encryptWith(key, Jwts.ENC.A256GCM)
                .compact();
    }
}
