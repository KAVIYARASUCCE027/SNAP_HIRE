package com.snaphirepro.assessment.controller;

import com.snaphirepro.assessment.dto.AssessmentTemplateResponse;
import com.snaphirepro.assessment.dto.AssessmentTemplateSummaryResponse;
import com.snaphirepro.assessment.dto.CreateTemplateRequest;
import com.snaphirepro.assessment.dto.PageResponse;
import com.snaphirepro.assessment.dto.QuestionRequest;
import com.snaphirepro.assessment.entity.CodingExample;
import com.snaphirepro.assessment.entity.AssessmentTemplateStatus;
import com.snaphirepro.assessment.security.CorrelationIdFilter;
import com.snaphirepro.assessment.security.JwtAccessDeniedHandler;
import com.snaphirepro.assessment.security.JwtAuthenticationEntryPoint;
import com.snaphirepro.assessment.security.JwtAuthenticationFilter;
import com.snaphirepro.assessment.security.SecurityConfig;
import com.snaphirepro.assessment.service.AssessmentTemplateService;
import tools.jackson.databind.ObjectMapper;
import com.snaphirepro.assessment.security.JweKeys;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Pageable;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.util.Date;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A real Spring MVC + Spring Security integration test — every other test in this service
 * (AssessmentEligibilityServiceTest, AssessmentTemplateServiceTest, AssessmentAssignmentServiceTest)
 * is a plain Mockito unit test that calls a service method directly in Java, which never touches
 * Spring MVC routing, the JwtAuthenticationFilter, or @PreAuthorize at all — a service-layer test
 * passing proves nothing about whether the HTTP layer actually enforces authentication or roles.
 * This class exists specifically to close that gap for the highest-value case: can a CANDIDATE
 * token reach a recruiter-only endpoint? (It must not.) See the Phase 3 verification report for
 * the full breakdown of what is and isn't covered by this project's test suite.
 *
 * `AssessmentTemplateService` itself is mocked — this test is about the controller/security
 * layer and request-parameter validation, not business logic (that's what the unit tests above
 * are for) or real persistence/transaction behavior (that's AssessmentAssignmentTransactionIT, a
 * real-MongoDB integration test added in the Phase 3/4 closure pass — see its class Javadoc).
 */
@WebMvcTest(controllers = AssessmentTemplateController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtAuthenticationEntryPoint.class,
        JwtAccessDeniedHandler.class, CorrelationIdFilter.class})
class AssessmentTemplateControllerSecurityTest {

    // Test-only key from src/test/resources/config/application.properties — the main
    // application.yml deliberately has no default for jwt.secret.
    @Value("${jwt.secret}")
    private String jwtSecret;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private AssessmentTemplateService templateService;

    private String token(String userId, String role) {
        SecretKey key = JweKeys.fromSecret(jwtSecret);
        Instant now = Instant.now();
        return Jwts.builder()
                .subject(userId)
                .claim("role", role)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusSeconds(300)))
                .encryptWith(key, Jwts.ENC.A256GCM)
                .compact();
    }

    private CreateTemplateRequest validCreateRequest() {
        CreateTemplateRequest request = new CreateTemplateRequest();
        request.setTitle("Backend Round");
        request.setDurationMinutes(60);
        return request;
    }

    @Test
    void requestWithNoTokenIsRejectedWithUnauthorized() throws Exception {
        mockMvc.perform(post("/api/v1/assessments/templates")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(validCreateRequest())))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void candidateTokenIsRejectedFromARecruiterOnlyEndpoint() throws Exception {
        mockMvc.perform(post("/api/v1/assessments/templates")
                        .header("Authorization", "Bearer " + token("candidate-1", "CANDIDATE"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(validCreateRequest())))
                .andExpect(status().isForbidden());
    }

    @Test
    void recruiterTokenIsAcceptedByARecruiterOnlyEndpoint() throws Exception {
        when(templateService.createTemplate(any(), any())).thenReturn(
                AssessmentTemplateResponse.builder().templateId("t1").status(AssessmentTemplateStatus.DRAFT).build());

        mockMvc.perform(post("/api/v1/assessments/templates")
                        .header("Authorization", "Bearer " + token("recruiter-1", "RECRUITER"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(validCreateRequest())))
                .andExpect(status().isCreated());
    }

    @Test
    void adminTokenIsAlsoAcceptedByARecruiterOnlyEndpoint() throws Exception {
        when(templateService.createTemplate(any(), any())).thenReturn(
                AssessmentTemplateResponse.builder().templateId("t1").status(AssessmentTemplateStatus.DRAFT).build());

        mockMvc.perform(post("/api/v1/assessments/templates")
                        .header("Authorization", "Bearer " + token("admin-1", "ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(validCreateRequest())))
                .andExpect(status().isCreated());
    }

    @Test
    void missingRequiredFieldIsRejectedWithBadRequest() throws Exception {
        CreateTemplateRequest invalid = new CreateTemplateRequest();
        // title is @NotBlank and left unset entirely.

        mockMvc.perform(post("/api/v1/assessments/templates")
                        .header("Authorization", "Bearer " + token("recruiter-1", "RECRUITER"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(invalid)))
                .andExpect(status().isBadRequest());
    }

    // ---------- GET /mine query-param handling (Phase 3/4 closure pass real-pagination work) ----------

    private PageResponse<AssessmentTemplateSummaryResponse> emptyPage() {
        return PageResponse.<AssessmentTemplateSummaryResponse>builder()
                .content(List.of()).page(0).size(20).totalElements(0).totalPages(0).build();
    }

    @Test
    void mineEndpointPassesSearchStatusSortAndDirectionThroughToTheService() throws Exception {
        when(templateService.listMyTemplates(eq("recruiter-1"), eq("Backend"), eq(AssessmentTemplateStatus.PUBLISHED), any(Pageable.class)))
                .thenReturn(emptyPage());

        mockMvc.perform(get("/api/v1/assessments/templates/mine")
                        .header("Authorization", "Bearer " + token("recruiter-1", "RECRUITER"))
                        .param("page", "0").param("size", "10")
                        .param("search", "Backend").param("status", "PUBLISHED")
                        .param("sort", "title").param("direction", "asc"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(0));
    }

    @Test
    void mineEndpointOmitsStatusEntirelyWhenNotProvided() throws Exception {
        when(templateService.listMyTemplates(eq("recruiter-1"), isNull(), isNull(), any(Pageable.class)))
                .thenReturn(emptyPage());

        mockMvc.perform(get("/api/v1/assessments/templates/mine")
                        .header("Authorization", "Bearer " + token("recruiter-1", "RECRUITER")))
                .andExpect(status().isOk());
    }

    @Test
    void mineEndpointRejectsAnInvalidStatusValueWithBadRequest() throws Exception {
        mockMvc.perform(get("/api/v1/assessments/templates/mine")
                        .header("Authorization", "Bearer " + token("recruiter-1", "RECRUITER"))
                        .param("status", "NOT_A_REAL_STATUS"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAMETER"));
    }

    @Test
    void mineEndpointRejectsAnUnsortableFieldWithBadRequest() throws Exception {
        mockMvc.perform(get("/api/v1/assessments/templates/mine")
                        .header("Authorization", "Bearer " + token("recruiter-1", "RECRUITER"))
                        .param("sort", "recruiterId"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAMETER"));
    }

    @Test
    void mineEndpointRejectsAnInvalidDirectionWithBadRequest() throws Exception {
        mockMvc.perform(get("/api/v1/assessments/templates/mine")
                        .header("Authorization", "Bearer " + token("recruiter-1", "RECRUITER"))
                        .param("direction", "sideways"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAMETER"));
    }

    @Test
    void mineEndpointIsRejectedForACandidateToken() throws Exception {
        mockMvc.perform(get("/api/v1/assessments/templates/mine")
                        .header("Authorization", "Bearer " + token("candidate-1", "CANDIDATE")))
                .andExpect(status().isForbidden());
    }

    /**
     * Request binding rather than security: Jackson must be able to build every nested request
     * type. CodingExample once had only @Builder's package-private constructor, so every coding
     * question with an example failed with a 500 before reaching the service.
     */
    @Test
    void codingQuestionWithExamplesIsAccepted() throws Exception {
        when(templateService.addQuestion(eq("t1"), eq("s1"), any(), eq("recruiter-1"), eq(false))).thenReturn(
                AssessmentTemplateResponse.builder().templateId("t1").status(AssessmentTemplateStatus.DRAFT).build());

        String codingQuestion = """
                {"type":"CODING","title":"Sum of two numbers","marks":10,
                 "codingProblem":{"problemStatement":"Print a + b.","executionMode":"STANDARD_INPUT",
                   "allowedLanguages":["python"],
                   "examples":[{"input":"2 3","output":"5","explanation":"2 + 3 = 5"}]}}
                """;

        mockMvc.perform(post("/api/v1/assessments/templates/t1/sections/s1/questions")
                        .header("Authorization", "Bearer " + token("recruiter-1", "RECRUITER"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(codingQuestion))
                .andExpect(status().isCreated());

        ArgumentCaptor<QuestionRequest> sent = ArgumentCaptor.forClass(QuestionRequest.class);
        verify(templateService).addQuestion(eq("t1"), eq("s1"), sent.capture(), eq("recruiter-1"), eq(false));
        CodingExample example = sent.getValue().getCodingProblem().getExamples().get(0);
        assertEquals("2 3", example.getInput());
        assertEquals("5", example.getOutput());
        assertEquals("2 + 3 = 5", example.getExplanation());
    }
}
