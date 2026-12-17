package com.snaphirepro.resume.client;

import tools.jackson.databind.ObjectMapper;
import com.snaphirepro.resume.model.ParsedResumeData;
import com.snaphirepro.resume.security.SystemTokenService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.util.Map;

/**
 * Calls ats-service (Python) to turn a resume's raw extracted text into structured data. Every
 * call is system-to-system — there is no end-user request in scope when this runs (it's invoked
 * from an {@code @Async} background worker) — so it always authenticates with a freshly minted
 * system token, never a forwarded user token.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AtsServiceClient {

    private final RestTemplate restTemplate;
    private final SystemTokenService systemTokenService;
    private final ObjectMapper objectMapper;

    @Value("${service.ats.url}")
    private String atsServiceUrl;

    /** Returns null if structuring fails — a parsing hiccup here must not fail the whole upload/parse pipeline. */
    public ParsedResumeData parseResume(String resumeId, String candidateId, String rawText) {
        String url = atsServiceUrl + "/api/v1/ats/parse-resume";

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(systemTokenService.mint());

        Map<String, String> body = Map.of(
                "resumeId", resumeId,
                "candidateId", candidateId,
                "rawText", rawText == null ? "" : rawText
        );

        try {
            var response = restTemplate.exchange(url, HttpMethod.POST, new HttpEntity<>(body, headers), String.class);
            if (response.getBody() == null) {
                return null;
            }
            return objectMapper.readValue(response.getBody(), ParsedResumeData.class);
        } catch (RestClientException | tools.jackson.core.JacksonException e) {
            log.warn("Structured resume parsing failed for resumeId {} (ats-service unavailable or errored)", resumeId, e);
            return null;
        }
    }
}
