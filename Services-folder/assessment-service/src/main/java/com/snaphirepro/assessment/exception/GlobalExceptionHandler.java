package com.snaphirepro.assessment.exception;

import com.snaphirepro.assessment.dto.ErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.bind.annotation.ExceptionHandler;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

@Slf4j
@ControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleResourceNotFoundException(ResourceNotFoundException ex, HttpServletRequest request) {
        log.warn("Resource not found: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.NOT_FOUND, "RESOURCE_NOT_FOUND", ex.getMessage(), request);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ErrorResponse> handleAccessDeniedException(AccessDeniedException ex, HttpServletRequest request) {
        log.warn("Access denied: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.FORBIDDEN, "FORBIDDEN", ex.getMessage(), request);
    }

    @ExceptionHandler(AssessmentNotEligibleException.class)
    public ResponseEntity<ErrorResponse> handleAssessmentNotEligibleException(AssessmentNotEligibleException ex, HttpServletRequest request) {
        log.warn("Assessment eligibility check failed: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.CONFLICT, "ASSESSMENT_NOT_ELIGIBLE", ex.getMessage(), request);
    }

    /**
     * Thrown by Spring Data MongoDB's @Version optimistic locking when a save's expected version
     * no longer matches — almost always because AssessmentAssignmentService's atomic lock-flip
     * (see AssessmentTemplate.locked's Javadoc) landed concurrently with this edit. 409, matching
     * the spec's explicit "Correctly handle backend lock errors caused by concurrent changes" —
     * the client's fix is to refetch the template (it's likely locked now) and retry or clone.
     */
    @ExceptionHandler(OptimisticLockingFailureException.class)
    public ResponseEntity<ErrorResponse> handleOptimisticLockingFailureException(OptimisticLockingFailureException ex, HttpServletRequest request) {
        log.warn("Optimistic locking conflict: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.CONFLICT, "CONCURRENT_MODIFICATION",
                "This assessment template was modified concurrently (it may have just been assigned to a candidate) — refresh and try again.", request);
    }

    @ExceptionHandler(InvalidAssessmentStateException.class)
    public ResponseEntity<ErrorResponse> handleInvalidAssessmentStateException(InvalidAssessmentStateException ex, HttpServletRequest request) {
        log.warn("Invalid assessment state transition: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.CONFLICT, "INVALID_ASSESSMENT_STATE", ex.getMessage(), request);
    }

    @ExceptionHandler(ProctoringUnavailableException.class)
    public ResponseEntity<ErrorResponse> handleProctoringUnavailableException(ProctoringUnavailableException ex, HttpServletRequest request) {
        log.warn("Proctoring analysis unavailable: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.SERVICE_UNAVAILABLE, "PROCTORING_UNAVAILABLE",
                "AI proctoring is temporarily unavailable. Please try again in a moment.", request);
    }

    @ExceptionHandler(CodeExecutionUnavailableException.class)
    public ResponseEntity<ErrorResponse> handleCodeExecutionUnavailableException(CodeExecutionUnavailableException ex, HttpServletRequest request) {
        log.warn("Code runner unavailable: {}", ex.getMessage());
        // The message is ours (never the runner's raw output), and tells the candidate what to do.
        return buildErrorResponse(HttpStatus.SERVICE_UNAVAILABLE, "CODE_RUNNER_UNAVAILABLE", ex.getMessage(), request);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidationExceptions(MethodArgumentNotValidException ex, HttpServletRequest request) {
        Map<String, String> errors = new HashMap<>();
        ex.getBindingResult().getFieldErrors().forEach(error ->
            errors.put(error.getField(), error.getDefaultMessage()));

        log.warn("Validation error: {}", errors);

        ErrorResponse errorResponse = ErrorResponse.builder()
                .timestamp(Instant.now().toString())
                .status(HttpStatus.BAD_REQUEST.value())
                .code("VALIDATION_ERROR")
                .message("Invalid input data")
                .path(request.getRequestURI())
                .build();

        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(errorResponse);
    }

    /**
     * Thrown by controller-level query-parameter validation (invalid status/sort/direction values
     * on GET /mine, etc.) — a caller-input problem, not a server fault, so this must resolve to
     * 400 rather than falling through to the generic 500 handler below.
     */
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArgumentException(IllegalArgumentException ex, HttpServletRequest request) {
        log.warn("Invalid request parameter: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.BAD_REQUEST, "INVALID_PARAMETER", ex.getMessage(), request);
    }

    @ExceptionHandler(org.springframework.dao.DuplicateKeyException.class)
    public ResponseEntity<ErrorResponse> handleDuplicateKeyException(org.springframework.dao.DuplicateKeyException ex, HttpServletRequest request) {
        log.warn("MongoDB DuplicateKeyException: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.CONFLICT, "CONFLICT", "A duplicate record exists", request);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleGenericException(Exception ex, HttpServletRequest request) {
        if ("APPLICATION_SERVICE_UNAVAILABLE".equals(ex.getMessage()) || "JOB_SERVICE_UNAVAILABLE".equals(ex.getMessage())) {
            return buildErrorResponse(HttpStatus.SERVICE_UNAVAILABLE, "DOWNSTREAM_SERVICE_UNAVAILABLE", "A dependent service is currently unavailable", request);
        }
        log.error("Unhandled exception occurred", ex);
        return buildErrorResponse(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "An unexpected error occurred", request);
    }

    private ResponseEntity<ErrorResponse> buildErrorResponse(HttpStatus status, String code, String message, HttpServletRequest request) {
        ErrorResponse errorResponse = ErrorResponse.builder()
                .timestamp(Instant.now().toString())
                .status(status.value())
                .code(code)
                .message(message)
                .path(request.getRequestURI())
                .build();
        return ResponseEntity.status(status).body(errorResponse);
    }
}
