package com.snaphirepro.application.client;

import tools.jackson.databind.JsonNode;
import com.snaphirepro.application.client.dto.CandidateSummary;
import com.snaphirepro.application.security.SystemTokenService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;

/**
 * Resolves candidate identity for recruiter-facing application views.
 *
 * Enrichment is best-effort: a candidate who never filled in a profile, or a user-service
 * outage, must not take down the applicant list, so every failure degrades to no summary.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class UserServiceClient {

    private final RestTemplate restTemplate;
    private final SystemTokenService systemTokenService;

    @Value("${service.user.url}")
    private String userServiceUrl;

    /** Asked with the caller's own token, so only recruiters and admins get an answer. */
    public CandidateSummary getCandidateSummary(String candidateId) {
        return fetchSummary(candidateId, null);
    }

    /**
     * The candidate's name, or null when unknown. Asked with this service's system token, because
     * it runs on the candidate's own request (to name them in the recruiter's new-application
     * notification) and user-service gives summaries only to recruiters and admins.
     */
    public String findCandidateName(String candidateId) {
        try {
            CandidateSummary summary = fetchSummary(candidateId, systemTokenService.mint());
            return summary == null ? null : summary.getName();
        } catch (RuntimeException e) {
            log.warn("Could not resolve the name of candidate {}: {}", candidateId, e.getMessage());
            return null;
        }
    }

    /** @param bearerToken a token to send instead of the caller's own, or null to forward the caller's */
    private CandidateSummary fetchSummary(String candidateId, String bearerToken) {
        if (candidateId == null || candidateId.isBlank()) {
            return null;
        }

        String url = userServiceUrl + "/api/v1/users/" + candidateId + "/summary";
        try {
            ResponseEntity<JsonNode> response;
            if (bearerToken == null) {
                response = restTemplate.getForEntity(url, JsonNode.class);
            } else {
                HttpHeaders headers = new HttpHeaders();
                headers.setBearerAuth(bearerToken);
                response = restTemplate.exchange(url, HttpMethod.GET, new HttpEntity<>(headers), JsonNode.class);
            }
            JsonNode body = response.getBody();
            if (body == null || body.get("data") == null || body.get("data").isNull()) {
                return null;
            }
            return toSummary(candidateId, body.get("data"));
        } catch (RestClientException e) {
            log.debug("Could not resolve candidate summary for {}: {}", candidateId, e.getMessage());
            return null;
        }
    }

    /** Resolves a batch of candidates once each, so a page of applications costs one call per person. */
    public Map<String, CandidateSummary> getCandidateSummaries(Collection<String> candidateIds) {
        Map<String, CandidateSummary> summaries = new HashMap<>();
        for (String candidateId : new LinkedHashSet<>(candidateIds)) {
            CandidateSummary summary = getCandidateSummary(candidateId);
            if (summary != null) {
                summaries.put(candidateId, summary);
            }
        }
        return summaries;
    }

    private CandidateSummary toSummary(String candidateId, JsonNode data) {
        String firstName = text(data, "firstName");
        String lastName = text(data, "lastName");

        String name = null;
        if (firstName != null || lastName != null) {
            name = ((firstName == null ? "" : firstName) + " " + (lastName == null ? "" : lastName)).trim();
        }

        return CandidateSummary.builder()
                .candidateId(candidateId)
                .name(name)
                .email(text(data, "email"))
                .phone(text(data, "phone"))
                .location(text(data, "location"))
                .profileImageUrl(text(data, "profileImageUrl"))
                .build();
    }

    private String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (value.isMissingNode() || value.isNull()) {
            return null;
        }
        String text = value.asString();
        return (text == null || text.isBlank() || "null".equals(text)) ? null : text;
    }
}
