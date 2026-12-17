package com.snaphirepro.recruiter.controller;

import com.snaphirepro.recruiter.dto.CreateRecruiterProfileRequest;
import com.snaphirepro.recruiter.dto.RecruiterProfileResponse;
import com.snaphirepro.recruiter.service.RecruiterService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/recruiters")
@RequiredArgsConstructor
public class RecruiterController {

    private final RecruiterService recruiterService;

    @GetMapping("/me")
    public ResponseEntity<Map<String, Object>> getMyProfile() {
        String authUserId = getAuthenticatedUserId();
        RecruiterProfileResponse profile = recruiterService.getProfile(authUserId);
        return ResponseEntity.ok(createSuccessResponse(profile));
    }

    @PutMapping("/me")
    public ResponseEntity<Map<String, Object>> updateMyProfile(@Valid @RequestBody CreateRecruiterProfileRequest request) {
        String authUserId = getAuthenticatedUserId();
        RecruiterProfileResponse profile = recruiterService.updateProfile(authUserId, request);
        return ResponseEntity.ok(createSuccessResponse(profile));
    }

    @PatchMapping("/me")
    public ResponseEntity<Map<String, Object>> patchMyProfile(@Valid @RequestBody CreateRecruiterProfileRequest request) {
        // Treat PATCH identically to PUT
        return updateMyProfile(request);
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
