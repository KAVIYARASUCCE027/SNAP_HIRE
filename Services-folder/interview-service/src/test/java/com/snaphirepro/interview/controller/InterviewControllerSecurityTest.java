package com.snaphirepro.interview.controller;

import com.snaphirepro.interview.dto.FeedbackRequest;
import com.snaphirepro.interview.security.CorrelationIdFilter;
import com.snaphirepro.interview.security.JweKeys;
import com.snaphirepro.interview.security.JwtAccessDeniedHandler;
import com.snaphirepro.interview.security.JwtAuthenticationEntryPoint;
import com.snaphirepro.interview.security.JwtAuthenticationFilter;
import com.snaphirepro.interview.security.SecurityConfig;
import com.snaphirepro.interview.service.InterviewFeedbackService;
import com.snaphirepro.interview.service.InterviewLifecycleService;
import com.snaphirepro.interview.service.InterviewService;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.Named;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.util.Date;
import java.util.stream.Stream;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Real Spring MVC + Spring Security test of who may start, complete and review an interview. The
 * services' own check lets a caller who is not a listed interviewer through when they can read the
 * application, and the applying candidate can, so the role check on these endpoints is what keeps
 * a candidate from starting, completing or reviewing their own interview.
 */
@WebMvcTest(controllers = InterviewController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtAuthenticationEntryPoint.class,
        JwtAccessDeniedHandler.class, CorrelationIdFilter.class})
class InterviewControllerSecurityTest {

    /** A valid body, so only the caller's role decides the outcome. */
    private static final String FEEDBACK = "{\"rating\":5,\"recommendation\":\"STRONG_HIRE\"}";

    @Value("${jwt.secret}")
    private String jwtSecret;

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private InterviewService interviewService;

    @MockitoBean
    private InterviewLifecycleService interviewLifecycleService;

    @MockitoBean
    private InterviewFeedbackService interviewFeedbackService;

    private String bearer(String userId, String role) {
        SecretKey key = JweKeys.fromSecret(jwtSecret);
        Instant now = Instant.now();
        return "Bearer " + Jwts.builder().subject(userId).claim("role", role)
                .issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(300)))
                .encryptWith(key, Jwts.ENC.A256GCM).compact();
    }

    static Stream<Named<MockHttpServletRequestBuilder>> staffOnlyRequests() {
        return Stream.of(
                Named.of("start", post("/api/v1/interviews/int-1/start")),
                Named.of("complete", post("/api/v1/interviews/int-1/complete")),
                Named.of("submit feedback", post("/api/v1/interviews/int-1/feedback")
                        .contentType(MediaType.APPLICATION_JSON).content(FEEDBACK)),
                Named.of("update feedback", put("/api/v1/interviews/int-1/feedback/fb-1")
                        .contentType(MediaType.APPLICATION_JSON).content(FEEDBACK)));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("staffOnlyRequests")
    void candidateIsForbidden(MockHttpServletRequestBuilder request) throws Exception {
        mockMvc.perform(request.header("Authorization", bearer("cand-1", "CANDIDATE")))
                .andExpect(status().isForbidden());

        verifyNoInteractions(interviewLifecycleService, interviewFeedbackService);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("staffOnlyRequests")
    void requestWithNoTokenIsRejected(MockHttpServletRequestBuilder request) throws Exception {
        mockMvc.perform(request).andExpect(status().isUnauthorized());

        verifyNoInteractions(interviewLifecycleService, interviewFeedbackService);
    }

    @Test
    void recruiterReachesTheServicesOwnershipChecks() throws Exception {
        String recruiter = bearer("rec-1", "RECRUITER");

        mockMvc.perform(post("/api/v1/interviews/int-1/start").header("Authorization", recruiter))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/interviews/int-1/complete").header("Authorization", recruiter))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/interviews/int-1/feedback").header("Authorization", recruiter)
                        .contentType(MediaType.APPLICATION_JSON).content(FEEDBACK))
                .andExpect(status().isCreated());
        mockMvc.perform(put("/api/v1/interviews/int-1/feedback/fb-1").header("Authorization", recruiter)
                        .contentType(MediaType.APPLICATION_JSON).content(FEEDBACK))
                .andExpect(status().isOk());

        verify(interviewLifecycleService).startInterview("int-1", "rec-1", false);
        verify(interviewLifecycleService).completeInterview("int-1", "rec-1", false);
        verify(interviewFeedbackService).submitFeedback(eq("int-1"), any(FeedbackRequest.class), eq("rec-1"), eq(false));
        verify(interviewFeedbackService).updateFeedback(eq("int-1"), eq("fb-1"), any(FeedbackRequest.class), eq("rec-1"), eq(false));
    }

    @ParameterizedTest
    @ValueSource(strings = {"INTERVIEWER", "ADMIN"})
    void interviewerAndAdminCanStartAnInterview(String role) throws Exception {
        mockMvc.perform(post("/api/v1/interviews/int-1/start").header("Authorization", bearer("staff-1", role)))
                .andExpect(status().isOk());

        verify(interviewLifecycleService).startInterview("int-1", "staff-1", "ADMIN".equals(role));
    }
}
