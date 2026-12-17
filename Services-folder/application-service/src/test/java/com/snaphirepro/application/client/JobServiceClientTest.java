package com.snaphirepro.application.client;

import com.snaphirepro.application.config.RestTemplateConfig;
import com.snaphirepro.application.security.JweKeys;
import com.snaphirepro.application.security.SystemTokenService;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpRequest;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/**
 * When a candidate applies, the job's owner is looked up as this service: the candidate's own token,
 * which every other call forwards, gets the job without its recruiterId.
 */
class JobServiceClientTest {

    static final String SECRET = "test-secret-for-system-tokens-0123456789";
    private static final String JOB_URL = "http://job-service/api/v1/jobs/job-1";

    private MockRestServiceServer server;
    private JobServiceClient client;

    @BeforeEach
    void setUp() {
        RestTemplate restTemplate = new RestTemplateConfig().restTemplate(); // with the token-forwarding interceptor
        server = MockRestServiceServer.bindTo(restTemplate).build();
        client = new JobServiceClient(restTemplate, new SystemTokenService(SECRET));
        ReflectionTestUtils.setField(client, "jobServiceUrl", "http://job-service");

        MockHttpServletRequest candidateRequest = new MockHttpServletRequest();
        candidateRequest.addHeader(HttpHeaders.AUTHORIZATION, "Bearer candidate-token");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(candidateRequest));
    }

    @AfterEach
    void tearDown() {
        RequestContextHolder.resetRequestAttributes();
    }

    /** The request carries this service's system token and nothing else, not the candidate's as well. */
    static void assertSentWithTheSystemTokenOnly(ClientHttpRequest request) {
        List<String> authorization = request.getHeaders().get(HttpHeaders.AUTHORIZATION);
        assertNotNull(authorization);
        assertEquals(1, authorization.size(), "exactly one Authorization header");
        String subject = Jwts.parser()
                .decryptWith(JweKeys.fromSecret(SECRET))
                .build()
                .parseEncryptedClaims(authorization.get(0).substring("Bearer ".length()))
                .getPayload()
                .getSubject();
        assertEquals("system:application-service", subject);
    }

    @Test
    void theOwnerIsLookedUpWithTheSystemToken() {
        server.expect(requestTo(JOB_URL))
                .andExpect(method(HttpMethod.GET))
                .andExpect(JobServiceClientTest::assertSentWithTheSystemTokenOnly)
                .andRespond(withSuccess("{\"data\":{\"jobId\":\"job-1\",\"recruiterId\":\"recruiter-1\"}}",
                        MediaType.APPLICATION_JSON));

        assertEquals("recruiter-1", client.findRecruiterId("job-1"));
        server.verify();
    }

    @Test
    void otherCallsStillForwardTheCandidatesOwnToken() {
        server.expect(requestTo(JOB_URL))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer candidate-token"))
                .andRespond(withSuccess("{\"data\":{\"jobId\":\"job-1\",\"status\":\"PUBLISHED\"}}",
                        MediaType.APPLICATION_JSON));

        assertEquals("PUBLISHED", client.getJob("job-1").getStatus());
        server.verify();
    }

    @Test
    void aFailedLookupGivesNoRecruiterRatherThanAnError() {
        server.expect(requestTo(JOB_URL)).andRespond(withServerError());

        assertNull(client.findRecruiterId("job-1"));
        server.verify();
    }
}
