package com.snaphirepro.auth.exception;

/**
 * Google vouched for the person, but SnapHire will not sign them in with it. {@code reason} is the
 * short code the web app turns into a message: "unverified_email" or "linked_elsewhere".
 */
public class GoogleSignInRejectedException extends RuntimeException {

    private final String reason;

    public GoogleSignInRejectedException(String reason, String message) {
        super(message);
        this.reason = reason;
    }

    public String getReason() {
        return reason;
    }
}
