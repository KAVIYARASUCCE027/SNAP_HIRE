package com.snaphirepro.application.controller;

import com.snaphirepro.application.dto.ApplicationResponse;
import com.snaphirepro.application.dto.CreateApplicationRequest;
import com.snaphirepro.application.dto.PageResponse;
import com.snaphirepro.application.entity.ApplicationStatus;
import com.snaphirepro.application.service.ApplicationLifecycleService;
import com.snaphirepro.application.service.ApplicationService;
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
@RequestMapping("/api/v1/applications")
@RequiredArgsConstructor
public class ApplicationController {

    private final ApplicationService applicationService;
    private final ApplicationLifecycleService applicationLifecycleService;

    // --- Candidate Endpoints ---

    @PostMapping
    @PreAuthorize("hasRole('CANDIDATE')")
    public ResponseEntity<Map<String, Object>> createApplication(@Valid @RequestBody CreateApplicationRequest request) {
        String candidateId = getAuthenticatedUserId();
        ApplicationResponse response = applicationService.createApplication(candidateId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(createSuccessResponse(response));
    }

    @GetMapping("/me")
    @PreAuthorize("hasRole('CANDIDATE')")
    public ResponseEntity<Map<String, Object>> getMyApplications(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "DESC") String sortDir) {
            
        Pageable pageable = createPageable(page, size, sortBy, sortDir);
        String candidateId = getAuthenticatedUserId();
        PageResponse<ApplicationResponse> results = applicationService.getCandidateApplications(candidateId, pageable);
        
        return ResponseEntity.ok(createSuccessResponse(results));
    }
    
    @PostMapping("/{applicationId}/withdraw")
    @PreAuthorize("hasRole('CANDIDATE')")
    public ResponseEntity<Map<String, Object>> withdrawApplication(@PathVariable String applicationId) {
        String candidateId = getAuthenticatedUserId();
        ApplicationResponse response = applicationLifecycleService.withdrawApplication(applicationId, candidateId);
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    // --- Recruiter / Admin Endpoints ---

    // Recruiter-only: scoped to the caller's own postings, which is what job-service /jobs/mine resolves
    @GetMapping("/recruiter/me")
    @PreAuthorize("hasRole('RECRUITER')")
    public ResponseEntity<Map<String, Object>> getMyJobApplicants(
            @RequestParam(required = false) ApplicationStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "DESC") String sortDir) {

        Pageable pageable = createPageable(page, size, sortBy, sortDir);
        String recruiterId = getAuthenticatedUserId();

        PageResponse<ApplicationResponse> results = applicationService.getRecruiterApplications(recruiterId, status, pageable);
        return ResponseEntity.ok(createSuccessResponse(results));
    }

    @GetMapping("/job/{jobId}")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> getJobApplications(
            @PathVariable String jobId,
            @RequestParam(required = false) ApplicationStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "DESC") String sortDir) {
            
        Pageable pageable = createPageable(page, size, sortBy, sortDir);
        String recruiterId = getAuthenticatedUserId();
        boolean isAdmin = isAdmin();
        
        PageResponse<ApplicationResponse> results = applicationService.getJobApplications(jobId, recruiterId, isAdmin, status, pageable);
        return ResponseEntity.ok(createSuccessResponse(results));
    }
    
    @PostMapping("/{applicationId}/review")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> reviewApplication(@PathVariable String applicationId) {
        String recruiterId = getAuthenticatedUserId();
        ApplicationResponse response = applicationLifecycleService.reviewApplication(applicationId, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    @PostMapping("/{applicationId}/shortlist")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> shortlistApplication(@PathVariable String applicationId) {
        String recruiterId = getAuthenticatedUserId();
        ApplicationResponse response = applicationLifecycleService.shortlistApplication(applicationId, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    @PostMapping("/{applicationId}/reject")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> rejectApplication(@PathVariable String applicationId) {
        String recruiterId = getAuthenticatedUserId();
        ApplicationResponse response = applicationLifecycleService.rejectApplication(applicationId, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    @PostMapping("/{applicationId}/hire")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> hireApplication(@PathVariable String applicationId) {
        String recruiterId = getAuthenticatedUserId();
        ApplicationResponse response = applicationLifecycleService.hireApplication(applicationId, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    // --- Shared Endpoints ---

    @GetMapping("/{applicationId}")
    @PreAuthorize("hasRole('CANDIDATE') or hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> getApplication(@PathVariable String applicationId) {
        String userId = getAuthenticatedUserId();
        boolean isAdmin = isAdmin();
        boolean isCandidate = isCandidate();
        
        ApplicationResponse response = applicationService.getApplication(applicationId, userId, isAdmin, isCandidate);
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    // --- Utilities ---
    
    private Pageable createPageable(int page, int size, String sortBy, String sortDir) {
        if (page < 0) page = 0;
        if (size <= 0) size = 20;
        if (size > 100) size = 100;
        
        if (!List.of("createdAt", "updatedAt", "submittedAt", "status", "atsScore").contains(sortBy)) {
            sortBy = "createdAt";
        }
        
        Sort.Direction direction = sortDir.equalsIgnoreCase("ASC") ? Sort.Direction.ASC : Sort.Direction.DESC;
        return PageRequest.of(page, size, Sort.by(direction, sortBy));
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
    
    private boolean isCandidate() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_CANDIDATE"));
    }

    private Map<String, Object> createSuccessResponse(Object data) {
        Map<String, Object> response = new HashMap<>();
        response.put("data", data);
        response.put("traceId", MDC.get("X-Correlation-ID"));
        return response;
    }
}
