package com.snaphirepro.auth.exception;

/** Thrown when public self-registration asks for a role that only an administrator may grant. */
public class RoleNotAllowedException extends RuntimeException {
    public RoleNotAllowedException(String message) {
        super(message);
    }
}
