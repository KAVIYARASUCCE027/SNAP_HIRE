package com.snaphirepro.gateway.security;

import java.util.Arrays;
import java.util.List;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.reactive.EnableWebFluxSecurity;
import org.springframework.security.config.web.server.SecurityWebFiltersOrder;
import org.springframework.security.config.web.server.ServerHttpSecurity;
import org.springframework.security.web.server.SecurityWebFilterChain;
import org.springframework.security.web.server.authentication.AuthenticationWebFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.reactive.CorsConfigurationSource;
import org.springframework.web.cors.reactive.UrlBasedCorsConfigurationSource;

@Configuration
@EnableWebFluxSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationManager authenticationManager;
    private final JwtServerAuthenticationConverter authenticationConverter;
    private final CustomServerAuthenticationEntryPoint authenticationEntryPoint;
    private final CustomServerAccessDeniedHandler accessDeniedHandler;

    @Value("${CORS_ALLOWED_ORIGINS:http://localhost:5173,http://localhost:5174}")
    private String allowedOrigins;

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        // Trimmed and empty-filtered: CORS_ALLOWED_ORIGINS is a plain comma-separated env var a
        // human edits by hand, and browser CORS origin matching is an exact string comparison — a
        // stray space after a comma (e.g. "http://a,  http://b") would otherwise silently turn
        // into a origin entry that can never match a real Origin header, quietly locking that
        // frontend out with no indication why (confirmed during the Phase 3/4 closure pass CORS
        // review: the naive `.split(",")` here had no such protection).
        List<String> origins = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isEmpty())
                .toList();
        config.setAllowedOrigins(origins);
        config.setAllowedMethods(Arrays.asList("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("*"));
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    @Bean
    public SecurityWebFilterChain securityWebFilterChain(ServerHttpSecurity http) {
        
        AuthenticationWebFilter authenticationWebFilter = new AuthenticationWebFilter(authenticationManager);
        authenticationWebFilter.setServerAuthenticationConverter(authenticationConverter);
        authenticationWebFilter.setAuthenticationFailureHandler(
            new org.springframework.security.web.server.authentication.ServerAuthenticationEntryPointFailureHandler(authenticationEntryPoint)
        );

        return http
            .csrf(ServerHttpSecurity.CsrfSpec::disable) // Disabled because we use stateless JWT and HttpOnly cookies are only for refresh token, not access
            .cors(corsSpec -> corsSpec.configurationSource(corsConfigurationSource()))
            .exceptionHandling(exceptionHandlingSpec -> exceptionHandlingSpec
                .authenticationEntryPoint(authenticationEntryPoint)
                .accessDeniedHandler(accessDeniedHandler)
            )
            .authorizeExchange(exchanges -> exchanges
                // Allow CORS preflight requests
                .pathMatchers(HttpMethod.OPTIONS).permitAll()
                
                // Public endpoints
                .pathMatchers(HttpMethod.POST, "/api/v1/auth/register").permitAll()
                .pathMatchers(HttpMethod.POST, "/api/v1/auth/login").permitAll()
                // Sign in with Google: the button's config, the browser's trips to and back from Google,
                // and the web app's one-time code exchange.
                .pathMatchers(HttpMethod.GET, "/api/v1/auth/google/config", "/api/v1/auth/google/authorize", "/api/v1/auth/google/callback").permitAll()
                // ...and the same two browser trips where a Google client registered them outside /api/v1.
                .pathMatchers(HttpMethod.GET, "/auth/google/authorize", "/auth/google/callback").permitAll()
                .pathMatchers(HttpMethod.POST, "/api/v1/auth/google/exchange").permitAll()
                .pathMatchers(HttpMethod.POST, "/api/v1/auth/refresh").permitAll()
                .pathMatchers(HttpMethod.POST, "/api/v1/auth/logout").permitAll()
                // Password reset is for users who cannot log in. Not implemented in auth-service
                // yet (answers 404); a 401 here sent the frontend's forgot-password page to /login.
                .pathMatchers(HttpMethod.POST, "/api/v1/auth/forgot-password", "/api/v1/auth/verify-otp", "/api/v1/auth/reset-password").permitAll()
                
                // Job Discovery
                .pathMatchers(HttpMethod.GET, "/api/v1/jobs/**").permitAll()
                
                // Job Mutations (Requires RECRUITER or ADMIN)
                .pathMatchers(HttpMethod.POST, "/api/v1/jobs/**").hasAnyRole("RECRUITER", "ADMIN")
                .pathMatchers(HttpMethod.PUT, "/api/v1/jobs/**").hasAnyRole("RECRUITER", "ADMIN")
                .pathMatchers(HttpMethod.PATCH, "/api/v1/jobs/**").hasAnyRole("RECRUITER", "ADMIN")
                .pathMatchers(HttpMethod.DELETE, "/api/v1/jobs/**").hasAnyRole("RECRUITER", "ADMIN")
                
                // Actuator
                .pathMatchers("/actuator/**").permitAll()

                // WebSockets
                .pathMatchers("/ws/notifications/**").permitAll()
                
                // Everything else requires authentication
                .anyExchange().authenticated()
            )
            .addFilterAt(authenticationWebFilter, SecurityWebFiltersOrder.AUTHENTICATION)
            .build();
    }
}

