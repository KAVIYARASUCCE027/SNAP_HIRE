package com.snaphirepro.assessment.controller;

import com.snaphirepro.assessment.dto.ApplicationAssignmentSummaryResponse;
import com.snaphirepro.assessment.dto.AssessmentAssignmentResponse;
import com.snaphirepro.assessment.dto.AssignAssessmentRequest;
import com.snaphirepro.assessment.dto.BulkAssignAssessmentRequest;
import com.snaphirepro.assessment.dto.BulkAssignOutcome;
import com.snaphirepro.assessment.dto.PageResponse;
import com.snaphirepro.assessment.service.AssessmentAssignmentService;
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
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/assessments/assignments")
@RequiredArgsConstructor
public class AssessmentAssignmentController {

    private final AssessmentAssignmentService assignmentService;

    /**
     * Individual assignment. The backend independently re-verifies every ATS-eligibility
     * condition inside AssessmentEligibilityService — this endpoint never trusts that the
     * candidate/application the frontend showed as "eligible" actually still is by the time this
     * request lands (see ats_eligibility_rule in the spec: "backend validation is authoritative").
     */
    @PostMapping
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> assign(@Valid @RequestBody AssignAssessmentRequest request) {
        String recruiterId = getAuthenticatedUserId();
        AssessmentAssignmentResponse response = assignmentService.assignSingle(request, recruiterId, isAdmin());
        return ResponseEntity.status(HttpStatus.CREATED).body(createSuccessResponse(response));
    }

    @PostMapping("/bulk")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> bulkAssign(@Valid @RequestBody BulkAssignAssessmentRequest request) {
        String recruiterId = getAuthenticatedUserId();
        List<BulkAssignOutcome> outcomes = assignmentService.bulkAssign(request, recruiterId, isAdmin());
        return ResponseEntity.status(HttpStatus.CREATED).body(createSuccessResponse(outcomes));
    }

    /** The candidate's own Assessments page. `candidateId` comes only from the authenticated
     * token — never a request parameter — so there is no id a candidate could substitute to see
     * anyone else's list. */
    @GetMapping("/me")
    @PreAuthorize("hasRole('CANDIDATE')")
    public ResponseEntity<Map<String, Object>> getMyAssignments(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        String candidateId = getAuthenticatedUserId();
        Pageable pageable = createPageable(page, size);
        PageResponse<AssessmentAssignmentResponse> results = assignmentService.getMyAssignments(candidateId, pageable);
        return ResponseEntity.ok(createSuccessResponse(results));
    }

    /** A single assignment, for the candidate's detail/verification/workspace views. Ownership is
     * enforced inside the service (not just this route's role guard) — a candidate substituting
     * another candidate's assignmentId in the URL gets a 404, never a 403 that would confirm the
     * id exists at all. */
    @GetMapping("/{assignmentId}")
    @PreAuthorize("hasRole('CANDIDATE')")
    public ResponseEntity<Map<String, Object>> getAssignment(@PathVariable String assignmentId) {
        String candidateId = getAuthenticatedUserId();
        AssessmentAssignmentResponse response = assignmentService.getAssignmentForCandidate(assignmentId, candidateId);
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    /**
     * Backs the "Test Assigned" indicator on the recruiter's Applications list — one call for the
     * whole visible page of applicants rather than one per row. Read-only, so a GET with the ids
     * as a query param is fine; capped defensively since this is client-controlled input.
     */
    @GetMapping("/by-application")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> getAssignmentsByApplication(@RequestParam List<String> applicationIds) {
        if (applicationIds.size() > 200) {
            throw new IllegalArgumentException("At most 200 applicationIds may be queried at once");
        }
        List<ApplicationAssignmentSummaryResponse> results =
                assignmentService.getAssignmentSummariesForApplications(applicationIds, getAuthenticatedUserId(), isAdmin());
        return ResponseEntity.ok(createSuccessResponse(results));
    }

    private Pageable createPageable(int page, int size) {
        if (page < 0) page = 0;
        if (size <= 0) size = 20;
        if (size > 100) size = 100;
        return PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));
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

    private Map<String, Object> createSuccessResponse(Object data) {
        Map<String, Object> response = new HashMap<>();
        response.put("data", data);
        response.put("traceId", MDC.get("X-Correlation-ID"));
        return response;
    }
}
