package com.snaphirepro.auth.exception;

/** A "Sign in with Google" credential that is forged, expired, issued for another app, or unusable. */
public class InvalidGoogleTokenException extends RuntimeException {
    public InvalidGoogleTokenException(String message) {
        super(message);
    }

    public InvalidGoogleTokenException(String message, Throwable cause) {
        super(message, cause);
    }
}
