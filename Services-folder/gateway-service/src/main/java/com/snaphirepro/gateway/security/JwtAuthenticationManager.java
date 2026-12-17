package com.snaphirepro.gateway.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.ReactiveAuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.util.Collections;

@Slf4j
@Component
public class JwtAuthenticationManager implements ReactiveAuthenticationManager {

    private final SecretKey secretKey;

    public JwtAuthenticationManager(@Value("${jwt.secret}") String secret) {
        this.secretKey = JweKeys.fromSecret(secret);
    }

    @Override
    public Mono<Authentication> authenticate(Authentication authentication) {
        String token = authentication.getCredentials().toString();

        try {
            Claims claims = Jwts.parser()
                    .decryptWith(secretKey)
                    .build()
                    .parseEncryptedClaims(token)
                    .getPayload();

            String userId = claims.getSubject();
            String role = claims.get("role", String.class);
            String email = claims.get("email", String.class);

            if (userId == null || role == null) {
                // An empty result makes AuthenticationWebFilter fail with IllegalStateException
                // ("No provider found"), i.e. a 500. A token without identity is simply invalid.
                return Mono.error(new org.springframework.security.authentication.BadCredentialsException("JWT token is missing the sub or role claim"));
            }

            // Ensure role has ROLE_ prefix for Spring Security
            String authority = role.startsWith("ROLE_") ? role : "ROLE_" + role;

            UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                    userId,
                    token,
                    Collections.singletonList(new SimpleGrantedAuthority(authority))
            );
            
            // We can put extra details if needed
            return Mono.just(auth);

        } catch (JwtException | IllegalArgumentException e) {
            log.debug("Invalid JWT token: {}", e.getMessage());
            return Mono.error(new org.springframework.security.authentication.BadCredentialsException("Invalid JWT token"));
        }
    }
}
