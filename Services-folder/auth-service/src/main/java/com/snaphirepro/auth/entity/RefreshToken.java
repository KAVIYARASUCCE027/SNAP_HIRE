package com.snaphirepro.auth.entity;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Document(collection = "refresh_tokens")
public class RefreshToken {

    @Id
    private String id;

    @Indexed
    private String userId;

    @Indexed(unique = true)
    private String tokenHash;

    // TTL index: MongoDB deletes each token at its expiresAt. Same index as the deprecated
    // expireAfterSeconds = 0 (marked for removal), so existing collections are unaffected.
    @Indexed(expireAfter = "0s")
    private Instant expiresAt;

    private Instant createdAt;

    private Instant revokedAt;
}
