package com.snaphirepro.auth.security;

import tools.jackson.databind.ObjectMapper;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Without this, auth-service fell back to Spring Security's default entry point, which returns a
 * bare 403 for every unauthenticated request instead of 401 — found while live-testing the
 * FilterRegistrationBean fix (GET /api/v1/auth/me with no/invalid token returned 403, not 401).
 * That mismatch breaks the frontend's axios interceptor, which only attempts a token refresh on
 * 401; a legitimately expired token would look like a permissions error instead of an auth one.
 * Every other servlet service in this codebase already has this exact class wired in.
 */
@Component
@RequiredArgsConstructor
public class JwtAuthenticationEntryPoint implements AuthenticationEntryPoint {

    private final ObjectMapper objectMapper;

    @Override
    public void commence(HttpServletRequest request, HttpServletResponse response, AuthenticationException authException)
            throws IOException, ServletException {

        response.setStatus(HttpStatus.UNAUTHORIZED.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);

        String correlationId = request.getHeader("X-Correlation-ID");
        if (correlationId == null) {
            correlationId = UUID.randomUUID().toString();
        }

        Map<String, Object> errorResponse = new HashMap<>();
        errorResponse.put("timestamp", Instant.now().toString());
        errorResponse.put("status", HttpStatus.UNAUTHORIZED.value());
        errorResponse.put("code", "UNAUTHORIZED");
        errorResponse.put("message", "Authentication is required to access this resource");
        errorResponse.put("path", request.getRequestURI());
        errorResponse.put("traceId", correlationId);

        objectMapper.writeValue(response.getOutputStream(), errorResponse);
    }
}
