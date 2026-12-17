package com.snaphirepro.assessment.client;

import com.snaphirepro.assessment.client.dto.FrameAnalysisResult;
import com.snaphirepro.assessment.client.dto.ReferenceAnalysisResult;
import com.snaphirepro.assessment.config.ProctoringProperties;
import com.snaphirepro.assessment.exception.ProctoringUnavailableException;
import com.snaphirepro.assessment.security.SystemTokenService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Calls proctoring-service, the Python port of the standalone AI-Proctoring-System.
 *
 * Deliberately NOT the shared RestTemplate bean: that one forwards the caller's own Authorization
 * header, which here would be the candidate's token — and proctoring-service accepts only internal
 * system callers. This client always sends a freshly minted system token, and has its own
 * timeouts because frame analysis is CPU-bound and can legitimately take a few seconds under load.
 */
@Slf4j
@Component
public class ProctoringAnalysisClient {

    private final RestTemplate restTemplate;
    private final SystemTokenService systemTokenService;
    private final String baseUrl;

    public ProctoringAnalysisClient(ProctoringProperties properties, SystemTokenService systemTokenService) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofMillis(properties.connectTimeoutMs()));
        requestFactory.setReadTimeout(Duration.ofMillis(properties.readTimeoutMs()));
        this.restTemplate = new RestTemplate(requestFactory);
        this.systemTokenService = systemTokenService;
        this.baseUrl = properties.serviceUrl();
    }

    public ReferenceAnalysisResult analyzeReference(String image) {
        Map<String, Object> body = new HashMap<>();
        body.put("image", image);
        return post("/api/v1/proctoring/analyze/reference", body, ReferenceAnalysisResult.class);
    }

    public FrameAnalysisResult analyzeFrame(String image, List<Double> referenceEncoding) {
        Map<String, Object> body = new HashMap<>();
        body.put("image", image);
        body.put("referenceEncoding", referenceEncoding);
        return post("/api/v1/proctoring/analyze/frame", body, FrameAnalysisResult.class);
    }

    private <T> T post(String path, Map<String, Object> body, Class<T> responseType) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(systemTokenService.mint());
        try {
            T result = restTemplate.postForObject(baseUrl + path, new HttpEntity<>(body, headers), responseType);
            if (result == null) {
                throw new ProctoringUnavailableException("proctoring-service returned an empty response");
            }
            return result;
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode() == HttpStatus.UNPROCESSABLE_CONTENT || e.getStatusCode() == HttpStatus.BAD_REQUEST) {
                // The image itself was unusable — a caller-input problem, surfaced as 400.
                throw new IllegalArgumentException("The webcam image could not be processed. Please try again.");
            }
            log.error("proctoring-service rejected {} with {}", path, e.getStatusCode());
            throw new ProctoringUnavailableException("proctoring-service rejected the request: " + e.getStatusCode());
        } catch (RestClientException e) {
            log.warn("proctoring-service unreachable for {}: {}", path, e.getMessage());
            throw new ProctoringUnavailableException("proctoring-service is unavailable");
        }
    }
}
