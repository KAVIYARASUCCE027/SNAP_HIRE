package com.snaphirepro.job.controller;

import com.snaphirepro.job.dto.CreateJobRequest;
import com.snaphirepro.job.dto.JobResponse;
import com.snaphirepro.job.dto.PageResponse;
import com.snaphirepro.job.entity.EmploymentType;
import com.snaphirepro.job.entity.JobStatus;
import com.snaphirepro.job.entity.WorkMode;
import com.snaphirepro.job.service.JobLifecycleService;
import com.snaphirepro.job.service.JobSearchService;
import com.snaphirepro.job.service.JobService;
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
@RequestMapping("/api/v1/jobs")
@RequiredArgsConstructor
public class JobController {

    private final JobService jobService;
    private final JobLifecycleService jobLifecycleService;
    private final JobSearchService jobSearchService;

    // --- Public / Candidate Discovery ---

    @GetMapping
    public ResponseEntity<Map<String, Object>> searchJobs(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String location,
            @RequestParam(required = false) List<String> skills,
            @RequestParam(required = false) WorkMode workMode,
            @RequestParam(required = false) EmploymentType employmentType,
            @RequestParam(required = false) Integer experienceMin,
            @RequestParam(required = false) Integer experienceMax,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "DESC") String sortDir) {
            
        // Validate Pagination
        if (page < 0) page = 0;
        if (size <= 0) size = 20;
        if (size > 100) size = 100;
        
        // Validate Sort Field (whitelist)
        if (!List.of("createdAt", "publishedAt", "applicationDeadline", "title").contains(sortBy)) {
            sortBy = "createdAt";
        }
        
        Sort.Direction direction = sortDir.equalsIgnoreCase("ASC") ? Sort.Direction.ASC : Sort.Direction.DESC;
        Pageable pageable = PageRequest.of(page, size, Sort.by(direction, sortBy));
        
        PageResponse<JobResponse> results = jobSearchService.searchJobs(
                keyword, location, skills, workMode, employmentType, experienceMin, experienceMax, pageable);
                
        return ResponseEntity.ok(createSuccessResponse(results));
    }
    
    @GetMapping("/{jobId}")
    public ResponseEntity<Map<String, Object>> getJob(@PathVariable String jobId) {
        String currentUserId = getAuthenticatedUserIdSafe();
        boolean isAdmin = isAdminSafe();
        JobResponse response = jobService.getJob(jobId, currentUserId, isAdmin);
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    // --- Recruiter / Admin Management ---

    @PostMapping
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> createJob(@Valid @RequestBody CreateJobRequest request) {
        String recruiterId = getAuthenticatedUserId();
        JobResponse response = jobService.createJob(recruiterId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(createSuccessResponse(response));
    }

    @PutMapping("/{jobId}")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> updateJob(
            @PathVariable String jobId, 
            @Valid @RequestBody CreateJobRequest request) {
        String recruiterId = getAuthenticatedUserId();
        boolean isAdmin = isAdmin();
        JobResponse response = jobService.updateJob(jobId, recruiterId, isAdmin, request);
        return ResponseEntity.ok(createSuccessResponse(response));
    }
    
    @PatchMapping("/{jobId}")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> patchJob(
            @PathVariable String jobId, 
            @Valid @RequestBody CreateJobRequest request) {
        return updateJob(jobId, request);
    }
    
    @GetMapping("/mine")
    @PreAuthorize("hasRole('RECRUITER')")
    public ResponseEntity<Map<String, Object>> getMyJobs(
            @RequestParam(required = false) JobStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "DESC") String sortDir) {
            
        if (page < 0) page = 0;
        if (size <= 0) size = 20;
        if (size > 100) size = 100;
        
        if (!List.of("createdAt", "updatedAt", "publishedAt", "applicationDeadline", "status").contains(sortBy)) {
            sortBy = "createdAt";
        }
        
        Sort.Direction direction = sortDir.equalsIgnoreCase("ASC") ? Sort.Direction.ASC : Sort.Direction.DESC;
        Pageable pageable = PageRequest.of(page, size, Sort.by(direction, sortBy));
        
        String recruiterId = getAuthenticatedUserId();
        PageResponse<JobResponse> results = jobService.getMyJobs(recruiterId, status, pageable);
        
        return ResponseEntity.ok(createSuccessResponse(results));
    }

    // --- Lifecycle Transitions ---

    @PostMapping("/{jobId}/publish")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> publishJob(@PathVariable String jobId) {
        String recruiterId = getAuthenticatedUserId();
        JobResponse response = jobLifecycleService.publishJob(jobId, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }
    
    @PostMapping("/{jobId}/pause")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> pauseJob(@PathVariable String jobId) {
        String recruiterId = getAuthenticatedUserId();
        JobResponse response = jobLifecycleService.pauseJob(jobId, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }
    
    @PostMapping("/{jobId}/close")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> closeJob(@PathVariable String jobId) {
        String recruiterId = getAuthenticatedUserId();
        JobResponse response = jobLifecycleService.closeJob(jobId, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }
    
    @PostMapping("/{jobId}/archive")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> archiveJob(@PathVariable String jobId) {
        String recruiterId = getAuthenticatedUserId();
        JobResponse response = jobLifecycleService.archiveJob(jobId, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    // --- Utilities ---

    private String getAuthenticatedUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication.getName();
    }
    
    private String getAuthenticatedUserIdSafe() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated() || authentication.getName().equals("anonymousUser")) {
            return null;
        }
        return authentication.getName();
    }

    private boolean isAdmin() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));
    }
    
    private boolean isAdminSafe() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) return false;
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
