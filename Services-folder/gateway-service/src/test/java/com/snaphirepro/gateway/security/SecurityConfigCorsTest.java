package com.snaphirepro.gateway.security;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.reactive.CorsConfigurationSource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Plain unit tests against the CorsConfigurationSource bean itself (via ReflectionTestUtils to set
 * the @Value-injected allowedOrigins field, the same pattern Spring's own docs recommend for
 * testing @Value fields without booting a context) — no ApplicationContext or real HTTP round
 * trip needed, since corsConfigurationSource() doesn't touch anything else on this class.
 *
 * getCorsConfiguration(exchange) resolves purely by URL PATTERN ("/**" always matches) and always
 * returns a non-null CorsConfiguration — origin checking is a separate step Spring's own
 * CorsProcessor performs later by calling CorsConfiguration#checkOrigin(String), which returns the
 * matched origin string if allowed or null if not. These tests call checkOrigin directly, which is
 * the actual point where "is this origin allowed" is decided — an earlier draft of this test
 * incorrectly asserted on getCorsConfiguration's return value itself, which doesn't vary by origin
 * at all and would have silently passed regardless of whether origin restriction worked.
 *
 * Written during the Phase 3/4 closure pass's explicit CORS-safety review: confirms the
 * CORS_ALLOWED_ORIGINS env var is parsed correctly (including the whitespace-trimming fix that
 * review found — see SecurityConfig's own comment), that credentials + an exact allowed-origin
 * list is a safe combination, and that an origin NOT in the list is genuinely rejected rather than
 * silently reflected back (the actual security property CORS is meant to provide here).
 */
@ExtendWith(MockitoExtension.class)
class SecurityConfigCorsTest {

    @Mock private JwtAuthenticationManager authenticationManager;
    @Mock private JwtServerAuthenticationConverter authenticationConverter;
    @Mock private CustomServerAuthenticationEntryPoint authenticationEntryPoint;
    @Mock private CustomServerAccessDeniedHandler accessDeniedHandler;

    private CorsConfiguration corsConfigFor(String allowedOriginsValue) {
        SecurityConfig config = new SecurityConfig(authenticationManager, authenticationConverter, authenticationEntryPoint, accessDeniedHandler);
        ReflectionTestUtils.setField(config, "allowedOrigins", allowedOriginsValue);
        CorsConfigurationSource source = config.corsConfigurationSource();
        // Resolution is purely path-based ("/**"), so any exchange resolves the same configuration
        // — a bare MockServerWebExchange is enough; no Origin header needs to be attached here.
        CorsConfiguration resolved = source.getCorsConfiguration(
                org.springframework.mock.web.server.MockServerWebExchange.from(
                        org.springframework.mock.http.server.reactive.MockServerHttpRequest.options("/api/v1/jobs").build()));
        assertNotNull(resolved, "the CORS config must resolve for any request path under /**");
        return resolved;
    }

    @Test
    void allowsExactlyTheConfiguredOrigins() {
        CorsConfiguration config = corsConfigFor("http://localhost:5173,http://localhost:5190");

        assertEquals("http://localhost:5173", config.checkOrigin("http://localhost:5173"), "an explicitly listed origin must be allowed");
        assertEquals("http://localhost:5190", config.checkOrigin("http://localhost:5190"), "every listed origin must be allowed, not just the first");
    }

    @Test
    void rejectsAnOriginThatIsNotInTheAllowlist() {
        CorsConfiguration config = corsConfigFor("http://localhost:5173,http://localhost:5190");

        assertNull(config.checkOrigin("http://evil.example.com"),
                "an unlisted origin must be genuinely rejected, not reflected back — this is the actual security property CORS provides here");
    }

    @Test
    void trimsWhitespaceAroundEachOrigin() {
        // A stray space after the comma is an easy hand-edit typo in a .env file — this must not
        // silently lock that origin out (the exact bug this review found and SecurityConfig now guards against).
        CorsConfiguration config = corsConfigFor("http://localhost:5173,  http://localhost:5190 ");

        assertEquals("http://localhost:5190", config.checkOrigin("http://localhost:5190"),
                "whitespace around an origin in the env var must not prevent it from matching");
    }

    @Test
    void ignoresEmptyEntriesFromStrayCommas() {
        CorsConfiguration config = corsConfigFor("http://localhost:5173,,http://localhost:5190");

        assertFalse(config.getAllowedOrigins().contains(""), "a stray double-comma must not produce a blank allowed-origin entry");
        assertEquals("http://localhost:5173", config.checkOrigin("http://localhost:5173"), "real origins around the stray comma must still work");
    }

    @Test
    void allowsCredentialsOnlyAlongsideAnExactOriginListNeverAWildcard() {
        CorsConfiguration config = corsConfigFor("http://localhost:5173");

        assertTrue(config.getAllowCredentials(), "credentialed requests (cookies/Authorization) must be allowed for real frontend origins");
        assertFalse(config.getAllowedOrigins().contains("*"),
                "allowCredentials(true) combined with a wildcard origin is a genuine CORS security hole — Spring itself throws if both are set, "
                        + "but this asserts the config never attempts that combination in the first place");
    }

    @Test
    void restrictsMethodsToAnExplicitListRatherThanWildcard() {
        CorsConfiguration config = corsConfigFor("http://localhost:5173");

        assertEquals(java.util.List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"), config.getAllowedMethods());
    }
}
