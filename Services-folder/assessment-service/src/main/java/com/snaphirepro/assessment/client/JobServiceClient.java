package com.snaphirepro.assessment.client;

import tools.jackson.databind.JsonNode;
import com.snaphirepro.assessment.client.dto.JobValidationResponse;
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

/** Mirrors application-service's JobServiceClient.getJob exactly — same enumeration-prevention
 * shape, same "recruiterId present only for the owner/admin" ownership signal. */
@Slf4j
@Component
@RequiredArgsConstructor
public class JobServiceClient {

    private final RestTemplate restTemplate;

    @Value("${service.job.url}")
    private String jobServiceUrl;

    public JobValidationResponse getJob(String jobId) {
        String url = jobServiceUrl + "/api/v1/jobs/" + jobId;
        try {
            ResponseEntity<JsonNode> response = restTemplate.getForEntity(url, JsonNode.class);
            if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                JsonNode data = response.getBody().get("data");
                if (data != null) {
                    JobValidationResponse dto = new JobValidationResponse();
                    dto.setJobId(text(data, "jobId"));
                    dto.setRecruiterId(text(data, "recruiterId"));
                    dto.setTitle(text(data, "title"));
                    dto.setCompanyName(text(data, "companyName"));
                    dto.setStatus(text(data, "status"));
                    return dto;
                }
            }
            throw new ResourceNotFoundException("Job not found or invalid format returned");
        } catch (HttpClientErrorException.NotFound e) {
            throw new ResourceNotFoundException("Job not found with id: " + jobId);
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode() == HttpStatus.FORBIDDEN || e.getStatusCode() == HttpStatus.UNAUTHORIZED) {
                throw new ResourceNotFoundException("Job not found with id: " + jobId);
            }
            throw new RuntimeException("Error communicating with Job Service: " + e.getStatusCode());
        } catch (ResourceAccessException e) {
            throw new RuntimeException("JOB_SERVICE_UNAVAILABLE");
        }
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
