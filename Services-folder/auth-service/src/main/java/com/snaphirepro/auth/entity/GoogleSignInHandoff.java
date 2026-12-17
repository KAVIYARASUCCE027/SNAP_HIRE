package com.snaphirepro.auth.entity;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/**
 * A finished Google sign-in waiting for the web app to collect it. Google's redirect lands on this
 * service, which cannot hand tokens to the web app in a URL; it hands over a one-time code instead
 * (in the URL fragment), and the web app trades that code for the session. Only a hash of the code
 * is stored, and MongoDB deletes the record once {@code expiresAt} has passed.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Document(collection = "google_sign_in_handoffs")
public class GoogleSignInHandoff {

    @Id
    private String id;

    @Indexed(unique = true)
    private String codeHash;

    private String userId;

    private boolean newAccount;

    /** The name on the Google account, for a new account's profile. */
    private String firstName;

    private String lastName;

    /** "signin" or "signup" — which page the person started from. */
    private String mode;

    /** Where the web app should go afterwards (a path inside the app), if anywhere in particular. */
    private String returnTo;

    @Indexed(expireAfter = "0s")
    private Instant expiresAt;
}
