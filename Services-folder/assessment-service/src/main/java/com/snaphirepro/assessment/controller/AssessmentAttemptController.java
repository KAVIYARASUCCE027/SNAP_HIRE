package com.snaphirepro.assessment.controller;

import com.snaphirepro.assessment.dto.BrowserEventRequest;
import com.snaphirepro.assessment.dto.CodeRunRequest;
import com.snaphirepro.assessment.dto.FrameUploadRequest;
import com.snaphirepro.assessment.dto.SaveAnswerRequest;
import com.snaphirepro.assessment.dto.StartAttemptRequest;
import com.snaphirepro.assessment.service.AssessmentAttemptService;
import com.snaphirepro.assessment.service.CodeSubmissionService;
import com.snaphirepro.assessment.service.ProctoringService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.slf4j.MDC;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;

/**
 * The candidate taking a proctored assessment. candidateId always comes from the token, and
 * ownership of the attempt is re-checked in the service on every call (404 for someone else's).
 */
@RestController
@RequestMapping("/api/v1/assessments")
@RequiredArgsConstructor
@PreAuthorize("hasRole('CANDIDATE')")
public class AssessmentAttemptController {

    private final AssessmentAttemptService attemptService;
    private final ProctoringService proctoringService;
    private final CodeSubmissionService codeSubmissionService;

    /** Creates the attempt (consent required) or resumes the one already open. */
    @PostMapping("/assignments/{assignmentId}/attempts")
    public ResponseEntity<Map<String, Object>> startOrResume(@PathVariable String assignmentId,
                                                             @RequestBody(required = false) StartAttemptRequest request) {
        boolean consent = request != null && request.isConsentGiven();
        return ResponseEntity.ok(ok(attemptService.startOrResume(assignmentId, candidateId(), consent)));
    }

    @PostMapping("/attempts/{attemptId}/proctoring/reference")
    public ResponseEntity<Map<String, Object>> verifyIdentity(@PathVariable String attemptId, @Valid @RequestBody FrameUploadRequest request) {
        return ResponseEntity.ok(ok(proctoringService.registerReference(attemptId, candidateId(), request.getImage())));
    }

    /** Starts the timer. Requires identity verification to have succeeded. */
    @PostMapping("/attempts/{attemptId}/begin")
    public ResponseEntity<Map<String, Object>> begin(@PathVariable String attemptId) {
        return ResponseEntity.ok(ok(attemptService.begin(attemptId, candidateId())));
    }

    @GetMapping("/attempts/{attemptId}")
    public ResponseEntity<Map<String, Object>> getWorkspace(@PathVariable String attemptId) {
        return ResponseEntity.ok(ok(attemptService.getWorkspace(attemptId, candidateId())));
    }

    @PutMapping("/attempts/{attemptId}/answers")
    public ResponseEntity<Map<String, Object>> saveAnswer(@PathVariable String attemptId, @Valid @RequestBody SaveAnswerRequest request) {
        return ResponseEntity.ok(ok(attemptService.saveAnswer(attemptId, candidateId(), request)));
    }

    @PostMapping("/attempts/{attemptId}/submit")
    public ResponseEntity<Map<String, Object>> submit(@PathVariable String attemptId) {
        return ResponseEntity.ok(ok(attemptService.submit(attemptId, candidateId())));
    }

    /** Runs code against the question's sample cases (and optional custom input). Nothing is saved or scored. */
    @PostMapping("/attempts/{attemptId}/questions/{questionId}/run")
    public ResponseEntity<Map<String, Object>> runCode(@PathVariable String attemptId, @PathVariable String questionId,
                                                       @Valid @RequestBody CodeRunRequest request) {
        return ResponseEntity.ok(ok(codeSubmissionService.run(attemptId, candidateId(), questionId, request)));
    }

    /** Saves the code as the answer and judges it against every test case, hidden ones included. */
    @PostMapping("/attempts/{attemptId}/questions/{questionId}/submit")
    public ResponseEntity<Map<String, Object>> submitCode(@PathVariable String attemptId, @PathVariable String questionId,
                                                          @Valid @RequestBody CodeRunRequest request) {
        return ResponseEntity.ok(ok(codeSubmissionService.submit(attemptId, candidateId(), questionId, request)));
    }

    @PostMapping("/attempts/{attemptId}/proctoring/frames")
    public ResponseEntity<Map<String, Object>> uploadFrame(@PathVariable String attemptId, @Valid @RequestBody FrameUploadRequest request) {
        return ResponseEntity.ok(ok(proctoringService.analyzeFrame(attemptId, candidateId(), request.getImage())));
    }

    @PostMapping("/attempts/{attemptId}/proctoring/events")
    public ResponseEntity<Map<String, Object>> reportEvent(@PathVariable String attemptId, @Valid @RequestBody BrowserEventRequest request) {
        return ResponseEntity.ok(ok(proctoringService.recordBrowserEvent(attemptId, candidateId(), request)));
    }

    private String candidateId() {
        return SecurityContextHolder.getContext().getAuthentication().getName();
    }

    private Map<String, Object> ok(Object data) {
        Map<String, Object> response = new HashMap<>();
        response.put("data", data);
        response.put("traceId", MDC.get("X-Correlation-ID"));
        return response;
    }
}
