package com.snaphirepro.assessment.config;

import com.snaphirepro.assessment.security.SystemTokenService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.ClientHttpRequestInterceptor;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * When called from a live controller (a candidate/recruiter request in flight), propagates their
 * own Authorization header downstream — so job-service/application-service enforce the SAME
 * ownership checks they already enforce for that user, nothing duplicated here.
 *
 * When called from a background context with no live request (RequestContextHolder returns null —
 * a scheduled auto-submit sweep, an async evaluation callback), attaches a minted system token
 * instead of silently sending no Authorization header at all. Sending nothing is the exact,
 * previously-real bug this mirrors fixing in resume-service/ats-service: downstream services
 * would 401, and existing enumeration-prevention code collapses that into a generic 404 several
 * layers away from the real cause.
 */
@Configuration
@RequiredArgsConstructor
public class RestTemplateConfig {

    private final SystemTokenService systemTokenService;

    @Bean
    public RestTemplate restTemplate() {
        RestTemplate restTemplate = new RestTemplate();

        ClientHttpRequestInterceptor interceptor = (request, body, execution) -> {
            ServletRequestAttributes attributes = (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
            String authHeader = null;
            String correlationId = null;

            if (attributes != null) {
                HttpServletRequest servletRequest = attributes.getRequest();
                authHeader = servletRequest.getHeader(HttpHeaders.AUTHORIZATION);
                correlationId = servletRequest.getHeader("X-Correlation-ID");
            }

            request.getHeaders().add(HttpHeaders.AUTHORIZATION,
                    authHeader != null ? authHeader : "Bearer " + systemTokenService.mint());
            if (correlationId != null) {
                request.getHeaders().add("X-Correlation-ID", correlationId);
            }

            return execution.execute(request, body);
        };

        restTemplate.getInterceptors().add(interceptor);
        return restTemplate;
    }
}
