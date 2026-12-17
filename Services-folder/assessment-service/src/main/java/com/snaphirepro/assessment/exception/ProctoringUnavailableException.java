package com.snaphirepro.assessment.exception;

/** proctoring-service could not be reached or failed — mapped to 503 so the exam page keeps the
 * candidate working and simply retries the next frame, rather than treating it as their fault. */
public class ProctoringUnavailableException extends RuntimeException {
    public ProctoringUnavailableException(String message) {
        super(message);
    }
}
