package com.snaphirepro.application.exception;

public class JobApplicationClosedException extends RuntimeException {
    public JobApplicationClosedException(String message) {
        super(message);
    }
}
