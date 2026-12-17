package com.snaphirepro.assessment.controller;

import com.snaphirepro.assessment.dto.ApplicationAssignmentSummaryResponse;
import com.snaphirepro.assessment.entity.AssignmentStatus;
import com.snaphirepro.assessment.security.CorrelationIdFilter;
import com.snaphirepro.assessment.security.JwtAccessDeniedHandler;
import com.snaphirepro.assessment.security.JwtAuthenticationEntryPoint;
import com.snaphirepro.assessment.security.JwtAuthenticationFilter;
import com.snaphirepro.assessment.security.SecurityConfig;
import com.snaphirepro.assessment.service.AssessmentAssignmentService;
import com.snaphirepro.assessment.security.JweKeys;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.util.Date;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Real Spring MVC + Spring Security test for the same reason AssessmentTemplateControllerSecurityTest
 * exists — a Mockito unit test on the service never touches routing or @PreAuthorize. This also
 * proves the new static path GET /assignments/by-application does not collide with the existing
 * candidate-only GET /assignments/{assignmentId} — Spring must route a literal path segment ahead
 * of a path-variable pattern, and this asserts that actually holds rather than assuming it.
 */
@WebMvcTest(controllers = AssessmentAssignmentController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtAuthenticationEntryPoint.class,
        JwtAccessDeniedHandler.class, CorrelationIdFilter.class})
class AssessmentAssignmentControllerSecurityTest {

    @Value("${jwt.secret}")
    private String jwtSecret;

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AssessmentAssignmentService assignmentService;

    private String token(String userId, String role) {
        SecretKey key = JweKeys.fromSecret(jwtSecret);
        Instant now = Instant.now();
        return Jwts.builder().subject(userId).claim("role", role)
                .issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(300))).encryptWith(key, Jwts.ENC.A256GCM).compact();
    }

    @Test
    void recruiterCanQueryAssignmentsByApplication() throws Exception {
        when(assignmentService.getAssignmentSummariesForApplications(eq(List.of("app-1", "app-2")), eq("rec-1"), eq(false)))
                .thenReturn(List.of(ApplicationAssignmentSummaryResponse.builder()
                        .applicationId("app-1").assignmentId("as-1").templateTitle("Java Screening")
                        .status(AssignmentStatus.AVAILABLE).build()));

        mockMvc.perform(get("/api/v1/assessments/assignments/by-application")
                        .param("applicationIds", "app-1", "app-2")
                        .header("Authorization", "Bearer " + token("rec-1", "RECRUITER")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].applicationId").value("app-1"))
                .andExpect(jsonPath("$.data[0].templateTitle").value("Java Screening"))
                .andExpect(jsonPath("$.data[0].status").value("AVAILABLE"));
    }

    @Test
    void candidateCannotQueryAssignmentsByApplication() throws Exception {
        mockMvc.perform(get("/api/v1/assessments/assignments/by-application")
                        .param("applicationIds", "app-1")
                        .header("Authorization", "Bearer " + token("cand-1", "CANDIDATE")))
                .andExpect(status().isForbidden());
    }

    @Test
    void requestWithNoTokenIsRejected() throws Exception {
        mockMvc.perform(get("/api/v1/assessments/assignments/by-application").param("applicationIds", "app-1"))
                .andExpect(status().isUnauthorized());
    }

    /** The literal segment "by-application" must never be captured by the candidate-only
     * GET /assignments/{assignmentId} route as if it were an assignment id — proves the two
     * routes actually coexist correctly rather than silently shadowing one another. */
    @Test
    void byApplicationPathIsNotSwallowedByTheAssignmentIdRoute() throws Exception {
        when(assignmentService.getAssignmentSummariesForApplications(any(), any(), anyBoolean())).thenReturn(List.of());

        mockMvc.perform(get("/api/v1/assessments/assignments/by-application")
                        .param("applicationIds", "app-1")
                        .header("Authorization", "Bearer " + token("rec-1", "RECRUITER")))
                .andExpect(status().isOk());
        verify(assignmentService).getAssignmentSummariesForApplications(any(), any(), anyBoolean());
        verify(assignmentService, org.mockito.Mockito.never()).getAssignmentForCandidate(any(), any());
    }
}
