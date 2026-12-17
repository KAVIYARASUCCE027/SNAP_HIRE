package com.snaphirepro.resume.client;

import com.snaphirepro.resume.model.ParsedResumeData;
import com.snaphirepro.resume.security.SystemTokenService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

/**
 * Reads real ats-service output through the same Jackson path production uses. Before
 * ParsedResumeData had a no-args constructor, every one of these reads threw and parsedData was
 * stored as null, so no resume ever got a strength score or insights.
 */
@ExtendWith(MockitoExtension.class)
class AtsServiceClientTest {

    private static final String URL = "http://ats-service:8000/api/v1/ats/parse-resume";

    /** Verbatim shape of ats-service's /parse-resume response (pydantic, camelCase aliases). */
    private static final String ATS_RESPONSE = """
            {"fullName":"Ananya Rao","email":"ananya@example.com","phone":"+91 90000 22222","location":null,
             "skills":["CSS","GraphQL"],"programmingLanguages":["JavaScript","TypeScript"],
             "frameworks":["Node.js","React"],"databases":[],"cloudTechnologies":["AWS","Docker"],"tools":["Git"],
             "education":[{"degree":"BTech","branch":"CSE","institution":null,"gradeText":null}],
             "experience":[{"jobTitle":"Frontend Engineer","company":"Acme Labs",
                            "rawLine":"Frontend Engineer, Acme Labs (2019 - present)"}],
             "projects":[{"name":"Design system - React, Storybook","technologies":[],"description":null}],
             "certifications":["AWS Certified Cloud Practitioner"],"achievements":[],
             "yearsOfExperience":null,"extractedAt":"2026-11-15T10:01:30.977600Z"}
            """;

    @Mock
    private RestTemplate restTemplate;

    @Mock
    private SystemTokenService systemTokenService;

    private AtsServiceClient client;

    @BeforeEach
    void setUp() {
        client = new AtsServiceClient(restTemplate, systemTokenService, JsonMapper.builder().build());
        ReflectionTestUtils.setField(client, "atsServiceUrl", "http://ats-service:8000");
        when(systemTokenService.mint()).thenReturn("system-token");
    }

    private void respondWith(String body) {
        when(restTemplate.exchange(eq(URL), eq(HttpMethod.POST), any(HttpEntity.class), eq(String.class)))
                .thenReturn(ResponseEntity.ok(body));
    }

    @Test
    void readsTheAtsServiceResponseIntoParsedResumeData() {
        respondWith(ATS_RESPONSE);

        ParsedResumeData parsed = client.parseResume("resume-1", "candidate-1", "raw text");

        assertNotNull(parsed, "a well-formed ats-service response must not be dropped");
        assertEquals("Ananya Rao", parsed.getFullName());
        assertEquals(List.of("CSS", "GraphQL"), parsed.getSkills());
        assertEquals(List.of("Node.js", "React"), parsed.getFrameworks());
        assertEquals("BTech", parsed.getEducation().get(0).getDegree());
        assertEquals("CSE", parsed.getEducation().get(0).getBranch());
        assertEquals("Acme Labs", parsed.getExperience().get(0).getCompany());
        assertEquals("Design system - React, Storybook", parsed.getProjects().get(0).getName());
        assertEquals(List.of("AWS Certified Cloud Practitioner"), parsed.getCertifications());
        assertNull(parsed.getYearsOfExperience());
        assertEquals(Instant.parse("2026-11-15T10:01:30.977600Z"), parsed.getExtractedAt());
    }

    @Test
    void listsMissingFromTheResponseStayEmptyNotNull() {
        respondWith("""
                {"fullName":"Ananya Rao","projects":[{"name":"Dashboard"}]}
                """);

        ParsedResumeData parsed = client.parseResume("resume-1", "candidate-1", "raw text");

        assertNotNull(parsed);
        assertEquals(List.of(), parsed.getSkills());
        assertEquals(List.of(), parsed.getEducation());
        assertEquals(List.of(), parsed.getProjects().get(0).getTechnologies());
    }

    @Test
    void returnsNullWhenAtsServiceIsUnreachable() {
        when(restTemplate.exchange(eq(URL), eq(HttpMethod.POST), any(HttpEntity.class), eq(String.class)))
                .thenThrow(new ResourceAccessException("Connection refused"));

        assertNull(client.parseResume("resume-1", "candidate-1", "raw text"));
    }
}
