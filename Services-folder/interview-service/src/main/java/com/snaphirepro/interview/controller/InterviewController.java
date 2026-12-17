package com.snaphirepro.interview.controller;

import com.snaphirepro.interview.dto.CreateInterviewRequest;
import com.snaphirepro.interview.dto.FeedbackRequest;
import com.snaphirepro.interview.dto.InterviewResponse;
import com.snaphirepro.interview.dto.PageResponse;
import com.snaphirepro.interview.dto.RescheduleInterviewRequest;
import com.snaphirepro.interview.dto.UpdateInterviewRequest;
import com.snaphirepro.interview.entity.InterviewRoundType;
import com.snaphirepro.interview.entity.InterviewStatus;
import com.snaphirepro.interview.service.InterviewFeedbackService;
import com.snaphirepro.interview.service.InterviewLifecycleService;
import com.snaphirepro.interview.service.InterviewService;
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
@RequestMapping("/api/v1/interviews")
@RequiredArgsConstructor
public class InterviewController {

    private final InterviewService interviewService;
    private final InterviewLifecycleService interviewLifecycleService;
    private final InterviewFeedbackService interviewFeedbackService;

    // --- Scheduling (Recruiter / Admin) ---

    @PostMapping
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> createInterview(@Valid @RequestBody CreateInterviewRequest request) {
        String recruiterId = getAuthenticatedUserId();
        InterviewResponse response = interviewService.createInterview(request, recruiterId);
        return ResponseEntity.status(HttpStatus.CREATED).body(createSuccessResponse(response));
    }
    
    @PutMapping("/{interviewId}")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> updateInterview(@PathVariable String interviewId, @Valid @RequestBody UpdateInterviewRequest request) {
        String recruiterId = getAuthenticatedUserId();
        InterviewResponse response = interviewService.updateInterview(interviewId, request, recruiterId);
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    // --- Listings ---

    @GetMapping("/me")
    @PreAuthorize("hasRole('CANDIDATE')")
    public ResponseEntity<Map<String, Object>> getMyInterviews(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "scheduledStart") String sortBy,
            @RequestParam(defaultValue = "DESC") String sortDir) {
            
        Pageable pageable = createPageable(page, size, sortBy, sortDir);
        String candidateId = getAuthenticatedUserId();
        PageResponse<InterviewResponse> results = interviewService.getCandidateInterviews(candidateId, pageable);
        
        return ResponseEntity.ok(createSuccessResponse(results));
    }
    
    @GetMapping("/job/{jobId}")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> getJobInterviews(
            @PathVariable String jobId,
            @RequestParam(required = false) List<InterviewStatus> status,
            @RequestParam(required = false) List<InterviewRoundType> roundType,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "scheduledStart") String sortBy,
            @RequestParam(defaultValue = "ASC") String sortDir) {
            
        Pageable pageable = createPageable(page, size, sortBy, sortDir);
        String recruiterId = getAuthenticatedUserId();
        
        PageResponse<InterviewResponse> results = interviewService.getJobInterviews(jobId, recruiterId, isAdmin(), status, roundType, pageable);
        return ResponseEntity.ok(createSuccessResponse(results));
    }
    
    @GetMapping("/application/{applicationId}")
    @PreAuthorize("hasRole('CANDIDATE') or hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> getApplicationInterviews(
            @PathVariable String applicationId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "roundNumber") String sortBy,
            @RequestParam(defaultValue = "ASC") String sortDir) {
            
        Pageable pageable = createPageable(page, size, sortBy, sortDir);
        String userId = getAuthenticatedUserId();
        
        PageResponse<InterviewResponse> results = interviewService.getApplicationInterviews(applicationId, userId, isAdmin(), isCandidate(), pageable);
        return ResponseEntity.ok(createSuccessResponse(results));
    }
    
    @GetMapping("/{interviewId}")
    public ResponseEntity<Map<String, Object>> getInterview(@PathVariable String interviewId) {
        String userId = getAuthenticatedUserId();
        InterviewResponse response = interviewService.getInterview(interviewId, userId, isAdmin(), isCandidate());
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    // --- Lifecycle ---
    
    @PostMapping("/{interviewId}/reschedule")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> rescheduleInterview(@PathVariable String interviewId, @Valid @RequestBody RescheduleInterviewRequest request) {
        String recruiterId = getAuthenticatedUserId();
        InterviewResponse response = interviewLifecycleService.rescheduleInterview(interviewId, request, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }
    
    @PostMapping("/{interviewId}/cancel")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> cancelInterview(@PathVariable String interviewId) {
        String recruiterId = getAuthenticatedUserId();
        InterviewResponse response = interviewLifecycleService.cancelInterview(interviewId, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }
    
    @PostMapping("/{interviewId}/no-show")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> markNoShow(@PathVariable String interviewId) {
        String recruiterId = getAuthenticatedUserId();
        InterviewResponse response = interviewLifecycleService.markNoShow(interviewId, recruiterId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }
    
    // Interview staff only. For a caller who is not a listed interviewer, the services below accept
    // "can read the application" as proof of owning the job, and the applying candidate can read it
    // too: without this check a candidate could start, complete or review their own interview.
    @PostMapping("/{interviewId}/start")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('INTERVIEWER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> startInterview(@PathVariable String interviewId) {
        String userId = getAuthenticatedUserId();
        InterviewResponse response = interviewLifecycleService.startInterview(interviewId, userId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }
    
    @PostMapping("/{interviewId}/complete")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('INTERVIEWER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> completeInterview(@PathVariable String interviewId) {
        String userId = getAuthenticatedUserId();
        InterviewResponse response = interviewLifecycleService.completeInterview(interviewId, userId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }
    
    // --- Feedback ---
    
    // Interview staff only, for the same reason as start and complete above.
    @PostMapping("/{interviewId}/feedback")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('INTERVIEWER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> submitFeedback(@PathVariable String interviewId, @Valid @RequestBody FeedbackRequest request) {
        String userId = getAuthenticatedUserId();
        InterviewResponse response = interviewFeedbackService.submitFeedback(interviewId, request, userId, isAdmin());
        return ResponseEntity.status(HttpStatus.CREATED).body(createSuccessResponse(response));
    }
    
    @PutMapping("/{interviewId}/feedback/{feedbackId}")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('INTERVIEWER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> updateFeedback(@PathVariable String interviewId, @PathVariable String feedbackId, @Valid @RequestBody FeedbackRequest request) {
        String userId = getAuthenticatedUserId();
        InterviewResponse response = interviewFeedbackService.updateFeedback(interviewId, feedbackId, request, userId, isAdmin());
        return ResponseEntity.ok(createSuccessResponse(response));
    }

    // --- Utilities ---
    
    private Pageable createPageable(int page, int size, String sortBy, String sortDir) {
        if (page < 0) page = 0;
        if (size <= 0) size = 20;
        if (size > 100) size = 100;
        
        if (!List.of("createdAt", "scheduledStart", "roundNumber", "status").contains(sortBy)) {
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
