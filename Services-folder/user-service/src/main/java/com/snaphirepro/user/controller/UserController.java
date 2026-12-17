package com.snaphirepro.user.controller;

import com.snaphirepro.user.dto.UpdateUserProfileRequest;
import com.snaphirepro.user.dto.UserProfileResponse;
import com.snaphirepro.user.dto.UserSummaryResponse;
import com.snaphirepro.user.service.UserService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;

    @GetMapping("/me")
    public ResponseEntity<Map<String, Object>> getMyProfile() {
        String authUserId = getAuthenticatedUserId();
        UserProfileResponse profile = userService.getProfile(authUserId);
        return ResponseEntity.ok(createSuccessResponse(profile));
    }

    @PutMapping("/me")
    public ResponseEntity<Map<String, Object>> updateMyProfile(@Valid @RequestBody UpdateUserProfileRequest request) {
        String authUserId = getAuthenticatedUserId();
        UserProfileResponse profile = userService.updateProfile(authUserId, request);
        return ResponseEntity.ok(createSuccessResponse(profile));
    }
    
    @PatchMapping("/me")
    public ResponseEntity<Map<String, Object>> patchMyProfile(@Valid @RequestBody UpdateUserProfileRequest request) {
        return updateMyProfile(request); // For Phase 6, Treat PATCH identically to PUT
    }

    /**
     * Identity lookup for another user. Restricted to recruiters and admins, who need to
     * see who applied to their jobs; mirrors the recruiter access resume-service already grants.
     */
    @GetMapping("/{userId}/summary")
    @PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> getUserSummary(@PathVariable String userId) {
        UserSummaryResponse summary = userService.getSummary(userId);
        return ResponseEntity.ok(createSuccessResponse(summary));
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
