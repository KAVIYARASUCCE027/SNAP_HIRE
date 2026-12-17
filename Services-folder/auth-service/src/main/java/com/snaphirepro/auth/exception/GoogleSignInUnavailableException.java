package com.snaphirepro.auth.exception;

/** Google sign-in is not configured on this server, or Google's signing keys could not be fetched. */
public class GoogleSignInUnavailableException extends RuntimeException {
    public GoogleSignInUnavailableException(String message) {
        super(message);
    }

    public GoogleSignInUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
