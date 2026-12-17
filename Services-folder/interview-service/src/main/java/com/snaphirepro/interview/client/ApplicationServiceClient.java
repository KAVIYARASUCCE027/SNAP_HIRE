package com.snaphirepro.interview.client;

import tools.jackson.databind.JsonNode;
import com.snaphirepro.interview.client.dto.ApplicationValidationResponse;
import com.snaphirepro.interview.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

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
                    ApplicationValidationResponse validationResponse = new ApplicationValidationResponse();
                    validationResponse.setApplicationId(data.path("applicationId").asString());
                    validationResponse.setJobId(data.path("jobId").asString());
                    validationResponse.setCandidateId(data.path("candidateId").asString());
                    validationResponse.setStatus(data.path("status").asString());
                    validationResponse.setJobTitle(text(data, "jobTitle"));
                    return validationResponse;
                }
            }
            throw new ResourceNotFoundException("Application not found or invalid format returned");
        } catch (HttpClientErrorException.NotFound e) {
            throw new ResourceNotFoundException("Application not found with id: " + applicationId);
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode() == HttpStatus.FORBIDDEN || e.getStatusCode() == HttpStatus.UNAUTHORIZED) {
                // Return generic 404 to avoid enumeration
                throw new ResourceNotFoundException("Application not found with id: " + applicationId);
            }
            throw new RuntimeException("Error communicating with Application Service: " + e.getStatusCode());
        } catch (ResourceAccessException e) {
            throw new RuntimeException("APPLICATION_SERVICE_UNAVAILABLE"); // Mapped to 503 by handler
        }
    }

    /** A string field, with missing, JSON null and blank values read as null. */
    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (value.isMissingNode() || value.isNull()) {
            return null;
        }
        String text = value.asString();
        return text == null || text.isBlank() ? null : text;
    }
}
