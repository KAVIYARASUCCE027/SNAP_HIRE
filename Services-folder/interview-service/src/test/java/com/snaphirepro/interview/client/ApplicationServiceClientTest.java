package com.snaphirepro.interview.client;

import com.snaphirepro.interview.client.dto.ApplicationValidationResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.client.RestTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ApplicationServiceClientTest {

    private static final String URL = "http://application-service:8086/api/v1/applications/app-1";

    @Mock
    private RestTemplate restTemplate;

    private ApplicationServiceClient client;

    @BeforeEach
    void setUp() {
        client = new ApplicationServiceClient(restTemplate);
        ReflectionTestUtils.setField(client, "applicationServiceUrl", "http://application-service:8086");
    }

    private void respondWith(String applicationJson) {
        JsonNode body = JsonMapper.builder().build().readTree("{\"data\":" + applicationJson + ",\"traceId\":\"t-1\"}");
        when(restTemplate.getForEntity(URL, JsonNode.class)).thenReturn(ResponseEntity.ok(body));
    }

    @Test
    void readsTheJobTitleFromTheOwningRecruitersView() {
        respondWith("""
                {"applicationId":"app-1","jobId":"job-1","candidateId":"candidate-1","status":"SHORTLISTED",
                 "jobTitle":"Senior Frontend Engineer","companyName":"Northwind Labs"}
                """);

        ApplicationValidationResponse application = client.getApplication("app-1");

        assertEquals("Senior Frontend Engineer", application.getJobTitle());
        assertEquals("SHORTLISTED", application.getStatus());
        assertEquals("candidate-1", application.getCandidateId());
    }

    @Test
    void aViewWithoutTheJobTitleReadsAsNull() {
        respondWith("""
                {"applicationId":"app-1","jobId":"job-1","candidateId":"candidate-1","status":"SHORTLISTED","jobTitle":null}
                """);

        assertNull(client.getApplication("app-1").getJobTitle());
    }
}
