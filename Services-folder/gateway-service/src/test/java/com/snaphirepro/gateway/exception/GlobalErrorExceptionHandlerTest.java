package com.snaphirepro.gateway.exception;

import org.junit.jupiter.api.Test;

import java.net.ConnectException;
import java.net.UnknownHostException;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** An unreachable downstream service is a 503, not a gateway 500. */
class GlobalErrorExceptionHandlerTest {

    @Test
    void aServiceWhoseHostnameDoesNotResolveIsUnreachable() {
        // What the gateway sees when the service's container isn't running at all.
        assertTrue(GlobalErrorExceptionHandler.isUnreachable(
                new UnknownHostException("Failed to resolve 'assessment-service' [A(1)]")));
    }

    @Test
    void aRefusedConnectionIsUnreachable() {
        assertTrue(GlobalErrorExceptionHandler.isUnreachable(new ConnectException("Connection refused")));
    }

    @Test
    void aWrappedCauseIsFound() {
        assertTrue(GlobalErrorExceptionHandler.isUnreachable(
                new IllegalStateException("request failed", new UnknownHostException("assessment-service"))));
    }

    @Test
    void otherErrorsAreNotTreatedAsUnreachable() {
        assertFalse(GlobalErrorExceptionHandler.isUnreachable(new IllegalStateException("boom")));
        assertFalse(GlobalErrorExceptionHandler.isUnreachable(new RuntimeException((String) null)));
    }
}
