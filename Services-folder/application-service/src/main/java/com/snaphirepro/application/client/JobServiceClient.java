package com.snaphirepro.application.client;

import tools.jackson.databind.JsonNode;
import com.snaphirepro.application.client.dto.JobValidationResponse;
import com.snaphirepro.application.exception.ResourceNotFoundException;
import com.snaphirepro.application.security.SystemTokenService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Slf4j
@Component
@RequiredArgsConstructor
public class JobServiceClient {

    /** Upper bound on the pages of jobs pulled when listing everything a recruiter owns. */
    private static final int MAX_JOB_PAGES = 20;
    private static final int JOB_PAGE_SIZE = 100;

    private final RestTemplate restTemplate;
    private final SystemTokenService systemTokenService;

    @Value("${service.job.url}")
    private String jobServiceUrl;

    /**
     * The user id (JWT sub) of the recruiter who owns the job, or null when it can't be resolved.
     * Asked with this service's system token: job-service shows recruiterId only to the owner and
     * admins, so the applying candidate's own token gets the job without it. Only used to tell the
     * recruiter about a new application, so a failure here never fails the application.
     */
    public String findRecruiterId(String jobId) {
        String url = jobServiceUrl + "/api/v1/jobs/" + jobId;
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setBearerAuth(systemTokenService.mint());
            ResponseEntity<JsonNode> response =
                    restTemplate.exchange(url, HttpMethod.GET, new HttpEntity<>(headers), JsonNode.class);
            JsonNode body = response.getBody();
            JsonNode data = body == null ? null : body.get("data");
            return data == null ? null : text(data, "recruiterId");
        } catch (RuntimeException e) {
            log.warn("Could not resolve the recruiter who owns job {}: {}", jobId, e.getMessage());
            return null;
        }
    }

    public JobValidationResponse getJob(String jobId) {
        String url = jobServiceUrl + "/api/v1/jobs/" + jobId;
        try {
            ResponseEntity<JsonNode> response = restTemplate.getForEntity(url, JsonNode.class);
            if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                JsonNode data = response.getBody().get("data");
                if (data != null) {
                    return toJob(data);
                }
            }
            throw new ResourceNotFoundException("Job not found or invalid format returned");
        } catch (HttpClientErrorException.NotFound e) {
            throw new ResourceNotFoundException("Job not found with id: " + jobId);
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode() == HttpStatus.FORBIDDEN || e.getStatusCode() == HttpStatus.UNAUTHORIZED) {
                // Return generic 404 to avoid enumeration when 403 occurs inside job-service
                throw new ResourceNotFoundException("Job not found with id: " + jobId);
            }
            throw new RuntimeException("Error communicating with Job Service: " + e.getStatusCode());
        } catch (ResourceAccessException e) {
            throw new RuntimeException("JOB_SERVICE_UNAVAILABLE"); // Will be mapped to 503 by exception handler
        }
    }

    /**
     * Every job owned by the caller, resolved through the caller's own propagated token.
     * Used to scope the recruiter-wide applicant list to the recruiter's postings.
     */
    public List<JobValidationResponse> getMyJobs() {
        List<JobValidationResponse> jobs = new ArrayList<>();
        try {
            for (int page = 0; page < MAX_JOB_PAGES; page++) {
                String url = jobServiceUrl + "/api/v1/jobs/mine?page=" + page + "&size=" + JOB_PAGE_SIZE;
                ResponseEntity<JsonNode> response = restTemplate.getForEntity(url, JsonNode.class);

                JsonNode body = response.getBody();
                if (body == null || body.get("data") == null) {
                    break;
                }

                JsonNode content = body.get("data").path("content");
                if (!content.isArray() || content.isEmpty()) {
                    break;
                }

                for (JsonNode node : content) {
                    jobs.add(toJob(node));
                }

                int totalPages = body.get("data").path("totalPages").asInt(1);
                if (page + 1 >= totalPages) {
                    break;
                }
            }
            return jobs;
        } catch (HttpClientErrorException e) {
            log.warn("Job Service rejected the recruiter job listing: {}", e.getStatusCode());
            throw new RuntimeException("Error communicating with Job Service: " + e.getStatusCode());
        } catch (ResourceAccessException e) {
            throw new RuntimeException("JOB_SERVICE_UNAVAILABLE");
        }
    }

    private JobValidationResponse toJob(JsonNode data) {
        JobValidationResponse job = new JobValidationResponse();
        job.setJobId(text(data, "jobId"));
        job.setStatus(text(data, "status"));
        // Absent for anyone but the owner or an admin, so it doubles as the ownership signal
        job.setRecruiterId(text(data, "recruiterId"));
        job.setTitle(text(data, "title"));
        job.setCompanyName(text(data, "companyName"));

        String deadline = text(data, "applicationDeadline");
        if (deadline != null) {
            job.setApplicationDeadline(Instant.parse(deadline));
        }

        return job;
    }

    /** Reads a string field, collapsing missing, JSON null and blank values to null. */
    private String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (value.isMissingNode() || value.isNull()) {
            return null;
        }
        String text = value.asString();
        return (text == null || text.isBlank() || "null".equals(text)) ? null : text;
    }
}
