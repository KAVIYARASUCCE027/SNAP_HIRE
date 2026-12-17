package com.snaphirepro.assessment.controller;

import com.snaphirepro.assessment.dto.*;
import com.snaphirepro.assessment.entity.AssessmentTemplateStatus;
import com.snaphirepro.assessment.service.AssessmentTemplateService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.slf4j.MDC;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/**
 * Recruiter-only surface — every endpoint here is gated to RECRUITER/ADMIN, and ownership of the
 * specific template is re-checked inside AssessmentTemplateService on every call (never just the
 * role-level @PreAuthorize). No candidate ever reaches this controller: the candidate-safe,
 * hidden-content-redacted view is a separate Phase 6+ concern (see AssessmentQuestionCandidateView).
 */
@RestController
@RequestMapping("/api/v1/assessments/templates")
@RequiredArgsConstructor
@PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
public class AssessmentTemplateController {

    private final AssessmentTemplateService templateService;

    // ---- Template ----

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(@Valid @RequestBody CreateTemplateRequest request) {
        AssessmentTemplateResponse response = templateService.createTemplate(request, getAuthenticatedUserId());
        return ResponseEntity.status(HttpStatus.CREATED).body(ok(response));
    }

    @GetMapping("/mine")
    public ResponseEntity<Map<String, Object>> listMine(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "updatedAt") String sort,
            @RequestParam(defaultValue = "desc") String direction) {
        PageResponse<AssessmentTemplateSummaryResponse> response = templateService.listMyTemplates(
                getAuthenticatedUserId(), search, parseStatus(status), createPageable(page, size, sort, direction));
        return ResponseEntity.ok(ok(response));
    }

    @GetMapping("/{templateId}")
    public ResponseEntity<Map<String, Object>> get(@PathVariable String templateId) {
        AssessmentTemplateResponse response = templateService.getTemplate(templateId, getAuthenticatedUserId(), isAdmin());
        return ResponseEntity.ok(ok(response));
    }

    @PutMapping("/{templateId}")
    public ResponseEntity<Map<String, Object>> update(@PathVariable String templateId, @Valid @RequestBody UpdateTemplateRequest request) {
        AssessmentTemplateResponse response = templateService.updateTemplate(templateId, request, getAuthenticatedUserId(), isAdmin());
        return ResponseEntity.ok(ok(response));
    }

    @PostMapping("/{templateId}/publish")
    public ResponseEntity<Map<String, Object>> publish(@PathVariable String templateId) {
        AssessmentTemplateResponse response = templateService.publishTemplate(templateId, getAuthenticatedUserId(), isAdmin());
        return ResponseEntity.ok(ok(response));
    }

    @PostMapping("/{templateId}/archive")
    public ResponseEntity<Map<String, Object>> archive(@PathVariable String templateId) {
        AssessmentTemplateResponse response = templateService.archiveTemplate(templateId, getAuthenticatedUserId(), isAdmin());
        return ResponseEntity.ok(ok(response));
    }

    @PostMapping("/{templateId}/clone")
    public ResponseEntity<Map<String, Object>> clone(@PathVariable String templateId) {
        AssessmentTemplateResponse response = templateService.cloneTemplate(templateId, getAuthenticatedUserId(), isAdmin());
        return ResponseEntity.status(HttpStatus.CREATED).body(ok(response));
    }

    // ---- Sections ----

    @PostMapping("/{templateId}/sections")
    public ResponseEntity<Map<String, Object>> addSection(@PathVariable String templateId, @Valid @RequestBody SectionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ok(
                templateService.addSection(templateId, request, getAuthenticatedUserId(), isAdmin())));
    }

    @PutMapping("/{templateId}/sections/{sectionId}")
    public ResponseEntity<Map<String, Object>> updateSection(@PathVariable String templateId, @PathVariable String sectionId, @Valid @RequestBody SectionRequest request) {
        return ResponseEntity.ok(ok(
                templateService.updateSection(templateId, sectionId, request, getAuthenticatedUserId(), isAdmin())));
    }

    @DeleteMapping("/{templateId}/sections/{sectionId}")
    public ResponseEntity<Map<String, Object>> deleteSection(@PathVariable String templateId, @PathVariable String sectionId) {
        return ResponseEntity.ok(ok(
                templateService.deleteSection(templateId, sectionId, getAuthenticatedUserId(), isAdmin())));
    }

    @PutMapping("/{templateId}/sections/reorder")
    public ResponseEntity<Map<String, Object>> reorderSections(@PathVariable String templateId, @Valid @RequestBody ReorderRequest request) {
        return ResponseEntity.ok(ok(
                templateService.reorderSections(templateId, request, getAuthenticatedUserId(), isAdmin())));
    }

    // ---- Questions ----

    @PostMapping("/{templateId}/sections/{sectionId}/questions")
    public ResponseEntity<Map<String, Object>> addQuestion(@PathVariable String templateId, @PathVariable String sectionId, @Valid @RequestBody QuestionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ok(
                templateService.addQuestion(templateId, sectionId, request, getAuthenticatedUserId(), isAdmin())));
    }

    @PutMapping("/{templateId}/sections/{sectionId}/questions/{questionId}")
    public ResponseEntity<Map<String, Object>> updateQuestion(@PathVariable String templateId, @PathVariable String sectionId,
            @PathVariable String questionId, @Valid @RequestBody QuestionRequest request) {
        return ResponseEntity.ok(ok(
                templateService.updateQuestion(templateId, sectionId, questionId, request, getAuthenticatedUserId(), isAdmin())));
    }

    @DeleteMapping("/{templateId}/sections/{sectionId}/questions/{questionId}")
    public ResponseEntity<Map<String, Object>> deleteQuestion(@PathVariable String templateId, @PathVariable String sectionId, @PathVariable String questionId) {
        return ResponseEntity.ok(ok(
                templateService.deleteQuestion(templateId, sectionId, questionId, getAuthenticatedUserId(), isAdmin())));
    }

    @PutMapping("/{templateId}/sections/{sectionId}/questions/reorder")
    public ResponseEntity<Map<String, Object>> reorderQuestions(@PathVariable String templateId, @PathVariable String sectionId, @Valid @RequestBody ReorderRequest request) {
        return ResponseEntity.ok(ok(
                templateService.reorderQuestions(templateId, sectionId, request, getAuthenticatedUserId(), isAdmin())));
    }

    // ---- Test cases ----

    @PostMapping("/{templateId}/sections/{sectionId}/questions/{questionId}/test-cases")
    public ResponseEntity<Map<String, Object>> addTestCase(@PathVariable String templateId, @PathVariable String sectionId,
            @PathVariable String questionId, @Valid @RequestBody TestCaseRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ok(
                templateService.addTestCase(templateId, sectionId, questionId, request, getAuthenticatedUserId(), isAdmin())));
    }

    @PutMapping("/{templateId}/sections/{sectionId}/questions/{questionId}/test-cases/{testCaseId}")
    public ResponseEntity<Map<String, Object>> updateTestCase(@PathVariable String templateId, @PathVariable String sectionId,
            @PathVariable String questionId, @PathVariable String testCaseId, @Valid @RequestBody TestCaseRequest request) {
        return ResponseEntity.ok(ok(
                templateService.updateTestCase(templateId, sectionId, questionId, testCaseId, request, getAuthenticatedUserId(), isAdmin())));
    }

    @DeleteMapping("/{templateId}/sections/{sectionId}/questions/{questionId}/test-cases/{testCaseId}")
    public ResponseEntity<Map<String, Object>> deleteTestCase(@PathVariable String templateId, @PathVariable String sectionId,
            @PathVariable String questionId, @PathVariable String testCaseId) {
        return ResponseEntity.ok(ok(
                templateService.deleteTestCase(templateId, sectionId, questionId, testCaseId, getAuthenticatedUserId(), isAdmin())));
    }

    /** Judges the recruiter's own solution against every test case, hidden ones included. Nothing is stored. */
    @PostMapping("/{templateId}/sections/{sectionId}/questions/{questionId}/run")
    public ResponseEntity<Map<String, Object>> testRunCode(@PathVariable String templateId, @PathVariable String sectionId,
            @PathVariable String questionId, @Valid @RequestBody CodeRunRequest request) {
        return ResponseEntity.ok(ok(
                templateService.testRunCode(templateId, sectionId, questionId, request, getAuthenticatedUserId(), isAdmin())));
    }

    // ---- Utilities ----

    /** Fields a recruiter's own template list may be sorted by. Deliberately an allowlist rather
     * than accepting any client-supplied field name — an arbitrary/unindexed/nonexistent field
     * either errors unpredictably or silently no-ops in MongoDB, and neither should reach a
     * client-controlled query parameter unvalidated. */
    private static final Set<String> SORTABLE_FIELDS = Set.of("title", "status", "totalMarks", "createdAt", "updatedAt");

    private Pageable createPageable(int page, int size, String sort, String direction) {
        if (page < 0) page = 0;
        if (size <= 0) size = 20;
        if (size > 100) size = 100;

        if (!StringUtils.hasText(sort) || !SORTABLE_FIELDS.contains(sort)) {
            throw new IllegalArgumentException("Invalid sort field '" + sort + "'. Allowed: " + SORTABLE_FIELDS);
        }
        Sort.Direction dir;
        if ("asc".equalsIgnoreCase(direction)) {
            dir = Sort.Direction.ASC;
        } else if ("desc".equalsIgnoreCase(direction)) {
            dir = Sort.Direction.DESC;
        } else {
            throw new IllegalArgumentException("Invalid sort direction '" + direction + "'. Allowed: asc, desc");
        }
        return PageRequest.of(page, size, Sort.by(dir, sort));
    }

    private AssessmentTemplateStatus parseStatus(String status) {
        if (!StringUtils.hasText(status)) return null;
        try {
            return AssessmentTemplateStatus.valueOf(status.trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Invalid status '" + status + "'. Allowed: DRAFT, PUBLISHED, ARCHIVED");
        }
    }

    private String getAuthenticatedUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication.getName();
    }

    private boolean isAdmin() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));
    }

    private Map<String, Object> ok(Object data) {
        Map<String, Object> response = new HashMap<>();
        response.put("data", data);
        response.put("traceId", MDC.get("X-Correlation-ID"));
        return response;
    }
}
