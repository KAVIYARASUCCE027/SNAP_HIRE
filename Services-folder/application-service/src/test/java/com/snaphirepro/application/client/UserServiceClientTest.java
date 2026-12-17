package com.snaphirepro.application.client;

import com.snaphirepro.application.config.RestTemplateConfig;
import com.snaphirepro.application.security.SystemTokenService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/**
 * The applicant's name for the recruiter's notification is looked up as this service: user-service
 * gives candidate summaries only to recruiters and admins, and this runs on the candidate's request.
 */
class UserServiceClientTest {

    private static final String SUMMARY_URL = "http://user-service/api/v1/users/candidate-1/summary";

    private MockRestServiceServer server;
    private UserServiceClient client;

    @BeforeEach
    void setUp() {
        RestTemplate restTemplate = new RestTemplateConfig().restTemplate();
        server = MockRestServiceServer.bindTo(restTemplate).build();
        client = new UserServiceClient(restTemplate, new SystemTokenService(JobServiceClientTest.SECRET));
        ReflectionTestUtils.setField(client, "userServiceUrl", "http://user-service");

        MockHttpServletRequest candidateRequest = new MockHttpServletRequest();
        candidateRequest.addHeader(HttpHeaders.AUTHORIZATION, "Bearer candidate-token");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(candidateRequest));
    }

    @AfterEach
    void tearDown() {
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    void theApplicantsNameIsLookedUpWithTheSystemToken() {
        server.expect(requestTo(SUMMARY_URL))
                .andExpect(JobServiceClientTest::assertSentWithTheSystemTokenOnly)
                .andRespond(withSuccess("{\"data\":{\"firstName\":\"Ananya\",\"lastName\":\"Sharma\"}}",
                        MediaType.APPLICATION_JSON));

        assertEquals("Ananya Sharma", client.findCandidateName("candidate-1"));
        server.verify();
    }

    @Test
    void aRefusedLookupGivesNoName() {
        server.expect(requestTo(SUMMARY_URL)).andRespond(withStatus(HttpStatus.FORBIDDEN));

        assertNull(client.findCandidateName("candidate-1"));
        server.verify();
    }
}
