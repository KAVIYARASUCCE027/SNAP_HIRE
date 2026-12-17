package com.snaphirepro.assessment.exception;

/** The code runner (Piston) could not be reached, refused the job, or is saturated. Answered as 503. */
public class CodeExecutionUnavailableException extends RuntimeException {
    public CodeExecutionUnavailableException(String message) {
        super(message);
    }
}
