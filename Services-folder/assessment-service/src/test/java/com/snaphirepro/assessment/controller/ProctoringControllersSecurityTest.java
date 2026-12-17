package com.snaphirepro.assessment.controller;

import com.snaphirepro.assessment.security.CorrelationIdFilter;
import com.snaphirepro.assessment.security.JwtAccessDeniedHandler;
import com.snaphirepro.assessment.security.JwtAuthenticationEntryPoint;
import com.snaphirepro.assessment.security.JwtAuthenticationFilter;
import com.snaphirepro.assessment.security.SecurityConfig;
import com.snaphirepro.assessment.service.AssessmentAttemptService;
import com.snaphirepro.assessment.service.CodeSubmissionService;
import com.snaphirepro.assessment.service.ProctoringMonitorService;
import com.snaphirepro.assessment.service.ProctoringService;
import com.snaphirepro.assessment.security.JweKeys;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.util.Date;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Role boundaries of the exam and monitor APIs, through the real filter chain: a recruiter cannot
 * act as a candidate inside an exam, and a candidate cannot open the live monitor (which would
 * expose other candidates' webcam frames).
 */
@WebMvcTest(controllers = {AssessmentAttemptController.class, ProctoringMonitorController.class})
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtAuthenticationEntryPoint.class,
        JwtAccessDeniedHandler.class, CorrelationIdFilter.class})
class ProctoringControllersSecurityTest {

    @Value("${jwt.secret}")
    private String jwtSecret;

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private AssessmentAttemptService attemptService;
    @MockitoBean private ProctoringService proctoringService;
    @MockitoBean private ProctoringMonitorService monitorService;
    @MockitoBean private CodeSubmissionService codeSubmissionService;

    private String bearer(String userId, String role) {
        SecretKey key = JweKeys.fromSecret(jwtSecret);
        Instant now = Instant.now();
        return "Bearer " + Jwts.builder().subject(userId).claim("role", role)
                .issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(300))).encryptWith(key, Jwts.ENC.A256GCM).compact();
    }

    @Test
    void examEndpointsRequireAuthentication() throws Exception {
        mockMvc.perform(post("/api/v1/assessments/attempts/att-1/submit")).andExpect(status().isUnauthorized());
    }

    @Test
    void candidateCanUploadFramesForTheirOwnAttempt() throws Exception {
        mockMvc.perform(post("/api/v1/assessments/attempts/att-1/proctoring/frames")
                        .header("Authorization", bearer("cand-1", "CANDIDATE"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"image\":\"data:image/jpeg;base64,AAAA\"}"))
                .andExpect(status().isOk());
        // The candidate id handed to the service is the token subject, never a request value.
        verify(proctoringService).analyzeFrame(eq("att-1"), eq("cand-1"), anyString());
    }

    @Test
    void recruiterCannotSubmitAnswersInsideACandidatesExam() throws Exception {
        mockMvc.perform(post("/api/v1/assessments/attempts/att-1/submit")
                        .header("Authorization", bearer("rec-1", "RECRUITER")))
                .andExpect(status().isForbidden());
    }

    @Test
    void candidateCannotOpenTheLiveMonitor() throws Exception {
        mockMvc.perform(get("/api/v1/assessments/monitor/templates/t-1")
                        .header("Authorization", bearer("cand-1", "CANDIDATE")))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/assessments/monitor/evidence/ev-1")
                        .header("Authorization", bearer("cand-1", "CANDIDATE")))
                .andExpect(status().isForbidden());
    }

    @Test
    void recruiterCanOpenTheLiveMonitor() throws Exception {
        mockMvc.perform(get("/api/v1/assessments/monitor/templates/t-1")
                        .header("Authorization", bearer("rec-1", "RECRUITER")))
                .andExpect(status().isOk());
        verify(monitorService).getOverview("t-1", "rec-1", false);
    }

    @Test
    void terminationRequiresAReason() throws Exception {
        mockMvc.perform(post("/api/v1/assessments/monitor/attempts/att-1/terminate")
                        .header("Authorization", bearer("rec-1", "RECRUITER"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"\"}"))
                .andExpect(status().isBadRequest());
    }
}
