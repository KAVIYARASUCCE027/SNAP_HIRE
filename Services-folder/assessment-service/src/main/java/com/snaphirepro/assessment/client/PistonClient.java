package com.snaphirepro.assessment.client;

import com.snaphirepro.assessment.client.dto.PistonExecuteResponse;
import com.snaphirepro.assessment.client.dto.PistonPackage;
import com.snaphirepro.assessment.config.PistonProperties;
import com.snaphirepro.assessment.exception.CodeExecutionUnavailableException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/**
 * Talks to Piston (engineer-man/piston). Piston is internal-only and unauthenticated, so it must
 * never be reachable from outside the backend network; this service is its only caller.
 */
@Slf4j
@Component
public class PistonClient {

    /** Installing a runtime downloads and unpacks it (hundreds of MB for gcc or Java). */
    private static final Duration INSTALL_READ_TIMEOUT = Duration.ofMinutes(20);

    private final RestTemplate restTemplate;
    private final RestTemplate installRestTemplate;
    private final String baseUrl;

    public PistonClient(PistonProperties properties) {
        this.restTemplate = new RestTemplate(requestFactory(properties.connectTimeoutMs(), Duration.ofMillis(properties.readTimeoutMs())));
        this.installRestTemplate = new RestTemplate(requestFactory(properties.connectTimeoutMs(), INSTALL_READ_TIMEOUT));
        String url = properties.url() != null ? properties.url().trim() : "";
        this.baseUrl = url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }

    private static SimpleClientHttpRequestFactory requestFactory(int connectTimeoutMs, Duration readTimeout) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofMillis(connectTimeoutMs));
        factory.setReadTimeout(readTimeout);
        return factory;
    }

    /** One job: write the files, compile if the language needs it, run with stdin, return both stages. */
    public PistonExecuteResponse execute(Map<String, Object> request) {
        try {
            PistonExecuteResponse response = restTemplate.postForObject(baseUrl + "/api/v2/execute", request, PistonExecuteResponse.class);
            if (response == null) {
                throw new CodeExecutionUnavailableException("The code runner returned an empty response.");
            }
            return response;
        } catch (HttpStatusCodeException e) {
            // 400 means a runtime that isn't installed (yet) or a limit above Piston's configured
            // ceiling, both setup problems rather than anything the candidate did.
            log.warn("Piston rejected a job with {}: {}", e.getStatusCode(), e.getResponseBodyAsString());
            throw new CodeExecutionUnavailableException("The code runner could not run this language right now.");
        } catch (RestClientException e) {
            log.warn("Piston unreachable: {}", e.getMessage());
            throw new CodeExecutionUnavailableException("The code runner is unavailable.");
        }
    }

    /** Every runtime package in Piston's repository and whether it is installed. */
    public List<PistonPackage> packages() {
        try {
            PistonPackage[] packages = restTemplate.getForObject(baseUrl + "/api/v2/packages", PistonPackage[].class);
            return packages != null ? Arrays.asList(packages) : List.of();
        } catch (RestClientException e) {
            throw new CodeExecutionUnavailableException("The code runner is unavailable: " + e.getMessage());
        }
    }

    public void installPackage(String language, String version) {
        try {
            installRestTemplate.postForObject(baseUrl + "/api/v2/packages", Map.of("language", language, "version", version), Map.class);
        } catch (RestClientException e) {
            throw new CodeExecutionUnavailableException("Installing " + language + " " + version + " failed: " + e.getMessage());
        }
    }
}
