package com.snaphirepro.application.security;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/**
 * The key that encrypts and decrypts SnapHire tokens. Every token is an encrypted JWT (JWE, compact
 * form) with {@code "alg":"dir"} and {@code "enc":"A256GCM"}: AES-256-GCM hides the claims from
 * anyone holding the token (browser storage, logs, proxies), and because it is authenticated
 * encryption a token cannot be forged or altered without the key either.
 *
 * <p>The 256-bit AES key is the SHA-256 of the shared {@code JWT_SECRET}, so no new secret is
 * needed and every service derives the same key the same way: the Java services here, the Node
 * services (jose) and the Python services (jwcrypto).
 */
public final class JweKeys {

    /** Same floor as before: jjwt refused HMAC keys under 256 bits. */
    private static final int MIN_SECRET_BYTES = 32;

    private JweKeys() {
    }

    public static SecretKey fromSecret(String secret) {
        byte[] secretBytes = secret.getBytes(StandardCharsets.UTF_8);
        if (secretBytes.length < MIN_SECRET_BYTES) {
            throw new IllegalArgumentException("JWT_SECRET must be at least " + MIN_SECRET_BYTES + " bytes long");
        }
        try {
            return new SecretKeySpec(MessageDigest.getInstance("SHA-256").digest(secretBytes), "AES");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }
}
