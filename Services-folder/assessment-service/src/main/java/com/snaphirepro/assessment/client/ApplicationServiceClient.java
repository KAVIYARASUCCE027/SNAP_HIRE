package com.snaphirepro.assessment.client;

import tools.jackson.databind.JsonNode;
import com.snaphirepro.assessment.client.dto.ApplicationValidationResponse;
import com.snaphirepro.assessment.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

/** Mirrors interview-service's ApplicationServiceClient exactly (same enumeration-prevention
 * shape: a 401/403 from application-service collapses to a generic 404 here too), extended only
 * with the `status` field this service's eligibility gate needs. */
@Slf4j
@Component
@RequiredArgsConstructor
public class ApplicationServiceClient {

    private final RestTemplate restTemplate;

    @Value("${service.application.url}")
    private String applicationServiceUrl;

    public ApplicationValidationResponse getApplication(String applicationId) {
        String url = applicationServiceUrl + "/api/v1/applications/" + applicationId;
        try {
            ResponseEntity<JsonNode> response = restTemplate.getForEntity(url, JsonNode.class);
            if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                JsonNode data = response.getBody().get("data");
                if (data != null) {
                    ApplicationValidationResponse dto = new ApplicationValidationResponse();
                    dto.setApplicationId(text(data, "applicationId"));
                    dto.setJobId(text(data, "jobId"));
                    dto.setCandidateId(text(data, "candidateId"));
                    dto.setStatus(text(data, "status"));
                    dto.setAtsStatus(text(data, "atsStatus"));
                    // Recruiter/admin-only display fields — resolved by application-service from
                    // user-service; null for callers who aren't allowed to see them.
                    dto.setCandidateName(text(data, "candidateName"));
                    dto.setCandidateEmail(text(data, "candidateEmail"));
                    return dto;
                }
            }
            throw new ResourceNotFoundException("Application not found or invalid format returned");
        } catch (HttpClientErrorException.NotFound e) {
            throw new ResourceNotFoundException("Application not found with id: " + applicationId);
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode() == HttpStatus.FORBIDDEN || e.getStatusCode() == HttpStatus.UNAUTHORIZED) {
                throw new ResourceNotFoundException("Application not found with id: " + applicationId);
            }
            throw new RuntimeException("Error communicating with Application Service: " + e.getStatusCode());
        } catch (ResourceAccessException e) {
            throw new RuntimeException("APPLICATION_SERVICE_UNAVAILABLE");
        }
    }

    private String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (value.isMissingNode() || value.isNull()) {
            return null;
        }
        String text = value.asString();
        return (text == null || text.isBlank()) ? null : text;
    }
}
