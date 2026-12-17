package com.snaphirepro.assessment.controller;

import com.snaphirepro.assessment.dto.RecruiterWarningRequest;
import com.snaphirepro.assessment.dto.TerminateAttemptRequest;
import com.snaphirepro.assessment.service.ProctoringMonitorService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.slf4j.MDC;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;

/** Recruiter/admin live proctoring monitor. Template ownership is enforced in ProctoringMonitorService. */
@RestController
@RequestMapping("/api/v1/assessments/monitor")
@RequiredArgsConstructor
@PreAuthorize("hasRole('RECRUITER') or hasRole('ADMIN')")
public class ProctoringMonitorController {

    private final ProctoringMonitorService monitorService;

    @GetMapping("/templates/{templateId}")
    public ResponseEntity<Map<String, Object>> overview(@PathVariable String templateId) {
        return ResponseEntity.ok(ok(monitorService.getOverview(templateId, userId(), isAdmin())));
    }

    @GetMapping("/attempts/{attemptId}")
    public ResponseEntity<Map<String, Object>> attemptDetail(@PathVariable String attemptId) {
        return ResponseEntity.ok(ok(monitorService.getAttemptDetail(attemptId, userId(), isAdmin())));
    }

    @GetMapping("/attempts/{attemptId}/snapshot")
    public ResponseEntity<Map<String, Object>> latestSnapshot(@PathVariable String attemptId) {
        return ResponseEntity.ok(ok(monitorService.getLatestSnapshot(attemptId, userId(), isAdmin())));
    }

    @GetMapping("/evidence/{evidenceId}")
    public ResponseEntity<Map<String, Object>> evidence(@PathVariable String evidenceId) {
        return ResponseEntity.ok(ok(monitorService.getEvidence(evidenceId, userId(), isAdmin())));
    }

    @PostMapping("/attempts/{attemptId}/warnings")
    public ResponseEntity<Map<String, Object>> warn(@PathVariable String attemptId, @Valid @RequestBody RecruiterWarningRequest request) {
        return ResponseEntity.ok(ok(monitorService.sendWarning(attemptId, request.getMessage(), userId(), isAdmin())));
    }

    @PostMapping("/attempts/{attemptId}/terminate")
    public ResponseEntity<Map<String, Object>> terminate(@PathVariable String attemptId, @Valid @RequestBody TerminateAttemptRequest request) {
        return ResponseEntity.ok(ok(monitorService.terminate(attemptId, request.getReason(), userId(), isAdmin())));
    }

    private String userId() {
        return SecurityContextHolder.getContext().getAuthentication().getName();
    }

    private boolean isAdmin() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));
    }

    private Map<String, Object> ok(Object data) {
        Map<String, Object> response = new HashMap<>();
        response.put("data", data);
        response.put("traceId", MDC.get("X-Correlation-ID"));
        return response;
    }
}
