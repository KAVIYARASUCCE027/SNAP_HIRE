package com.snaphirepro.candidate.controller;

import com.snaphirepro.candidate.dto.CandidateProfileResponse;
import com.snaphirepro.candidate.dto.CreateCandidateProfileRequest;
import com.snaphirepro.candidate.dto.ProfileCompletenessResponse;
import com.snaphirepro.candidate.service.CandidateService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/candidates")
@RequiredArgsConstructor
public class CandidateController {

    private final CandidateService candidateService;

    @GetMapping("/me")
    public ResponseEntity<Map<String, Object>> getMyProfile() {
        String userId = getAuthenticatedUserId();
        CandidateProfileResponse profile = candidateService.getProfile(userId);
        return ResponseEntity.ok(createSuccessResponse(profile));
    }

    @PostMapping("/me")
    public ResponseEntity<Map<String, Object>> createMyProfile(@Valid @RequestBody CreateCandidateProfileRequest request) {
        String userId = getAuthenticatedUserId();
        CandidateProfileResponse profile = candidateService.createProfile(userId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(createSuccessResponse(profile));
    }

    @PutMapping("/me")
    public ResponseEntity<Map<String, Object>> updateMyProfile(@Valid @RequestBody CreateCandidateProfileRequest request) {
        String userId = getAuthenticatedUserId();
        CandidateProfileResponse profile = candidateService.updateProfile(userId, request);
        return ResponseEntity.ok(createSuccessResponse(profile));
    }

    @PatchMapping("/me")
    public ResponseEntity<Map<String, Object>> patchMyProfile(@Valid @RequestBody CreateCandidateProfileRequest request) {
        return updateMyProfile(request); // For Phase 6, Treat PATCH identically to PUT
    }

    @GetMapping("/me/completeness")
    public ResponseEntity<Map<String, Object>> getMyProfileCompleteness() {
        String userId = getAuthenticatedUserId();
        ProfileCompletenessResponse completeness = candidateService.calculateCompleteness(userId);
        return ResponseEntity.ok(createSuccessResponse(completeness));
    }

    private String getAuthenticatedUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication.getName(); // Extracted from JWT 'sub' claim
    }

    private Map<String, Object> createSuccessResponse(Object data) {
        Map<String, Object> response = new HashMap<>();
        response.put("data", data);
        response.put("traceId", org.slf4j.MDC.get("X-Correlation-ID"));
        return response;
    }
}
