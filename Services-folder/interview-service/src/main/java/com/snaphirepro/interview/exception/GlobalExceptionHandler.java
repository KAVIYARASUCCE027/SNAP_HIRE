package com.snaphirepro.interview.exception;

import com.snaphirepro.interview.dto.ErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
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

    @ExceptionHandler(InvalidInterviewStateException.class)
    public ResponseEntity<ErrorResponse> handleInvalidInterviewStateException(InvalidInterviewStateException ex, HttpServletRequest request) {
        log.warn("Invalid interview state: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.CONFLICT, "INVALID_INTERVIEW_STATUS", ex.getMessage(), request);
    }
    
    @ExceptionHandler(InterviewTimeConflictException.class)
    public ResponseEntity<ErrorResponse> handleInterviewTimeConflictException(InterviewTimeConflictException ex, HttpServletRequest request) {
        log.warn("Interview time conflict: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.CONFLICT, "INTERVIEW_TIME_CONFLICT", ex.getMessage(), request);
    }
    
    @ExceptionHandler(ApplicationNotEligibleException.class)
    public ResponseEntity<ErrorResponse> handleApplicationNotEligibleException(ApplicationNotEligibleException ex, HttpServletRequest request) {
        log.warn("Application not eligible: {}", ex.getMessage());
        return buildErrorResponse(HttpStatus.CONFLICT, "APPLICATION_NOT_ELIGIBLE", ex.getMessage(), request);
    }
    
    @ExceptionHandler(org.springframework.dao.DuplicateKeyException.class)
    public ResponseEntity<ErrorResponse> handleDuplicateKeyException(org.springframework.dao.DuplicateKeyException ex, HttpServletRequest request) {
        log.warn("MongoDB DuplicateKeyException: {}", ex.getMessage());
        if (ex.getMessage().contains("roundNumber")) {
            return buildErrorResponse(HttpStatus.CONFLICT, "ROUND_ALREADY_EXISTS", "This round number already exists for this application", request);
        } else if (ex.getMessage().contains("reviewerId")) {
            return buildErrorResponse(HttpStatus.CONFLICT, "FEEDBACK_ALREADY_EXISTS", "You have already submitted feedback for this interview", request);
        }
        return buildErrorResponse(HttpStatus.CONFLICT, "CONFLICT", "A duplicate record exists", request);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleGenericException(Exception ex, HttpServletRequest request) {
        if ("APPLICATION_SERVICE_UNAVAILABLE".equals(ex.getMessage())) {
            return buildErrorResponse(HttpStatus.SERVICE_UNAVAILABLE, "DOWNSTREAM_SERVICE_UNAVAILABLE", "Application Service is currently unavailable", request);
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
