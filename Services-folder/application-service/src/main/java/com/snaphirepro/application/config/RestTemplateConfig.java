package com.snaphirepro.application.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.ClientHttpRequestInterceptor;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import jakarta.servlet.http.HttpServletRequest;

import java.time.Duration;

@Configuration
public class RestTemplateConfig {

    @Value("${service.job.timeout.connect:5000}")
    private int connectTimeoutMs;

    @Value("${service.job.timeout.read:10000}")
    private int readTimeoutMs;

    @Bean
    public RestTemplate restTemplate() {
        // Bound the wait on downstream services so a slow dependency cannot pin a request thread
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofMillis(connectTimeoutMs));
        requestFactory.setReadTimeout(Duration.ofMillis(readTimeoutMs));

        RestTemplate restTemplate = new RestTemplate(requestFactory);

        ClientHttpRequestInterceptor interceptor = (request, body, execution) -> {
            ServletRequestAttributes attributes = (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
            if (attributes != null) {
                HttpServletRequest servletRequest = attributes.getRequest();

                // Propagate Authorization Header, unless the call brings its own: a lookup made
                // with this service's system token must not also carry the caller's token.
                String authHeader = servletRequest.getHeader(HttpHeaders.AUTHORIZATION);
                if (authHeader != null && request.getHeaders().getFirst(HttpHeaders.AUTHORIZATION) == null) {
                    request.getHeaders().add(HttpHeaders.AUTHORIZATION, authHeader);
                }

                // Propagate Correlation ID
                String correlationId = servletRequest.getHeader("X-Correlation-ID");
                if (correlationId != null) {
                    request.getHeaders().add("X-Correlation-ID", correlationId);
                }
            }
            return execution.execute(request, body);
        };

        restTemplate.getInterceptors().add(interceptor);
        return restTemplate;
    }
}
