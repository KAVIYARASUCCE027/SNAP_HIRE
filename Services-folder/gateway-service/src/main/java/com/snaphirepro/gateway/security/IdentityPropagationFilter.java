package com.snaphirepro.gateway.security;

import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.ReactiveSecurityContextHolder;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.util.stream.Collectors;

@Component
public class IdentityPropagationFilter implements GlobalFilter, Ordered {

    public static final String X_AUTHENTICATED_USER_ID = "X-Authenticated-User-Id";
    public static final String X_AUTHENTICATED_ROLE = "X-Authenticated-Role";

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        
        // Step 1: Strip any client-supplied identity headers to prevent spoofing
        ServerHttpRequest requestBuilder = exchange.getRequest().mutate()
                .headers(httpHeaders -> {
                    httpHeaders.remove(X_AUTHENTICATED_USER_ID);
                    httpHeaders.remove(X_AUTHENTICATED_ROLE);
                })
                .build();
        
        ServerWebExchange strippedExchange = exchange.mutate().request(requestBuilder).build();

        // Step 2: Inject authenticated identity if present
        return ReactiveSecurityContextHolder.getContext()
                .map(SecurityContext::getAuthentication)
                .filter(Authentication::isAuthenticated)
                .map(authentication -> {
                    String userId = authentication.getName();
                    String role = authentication.getAuthorities().stream()
                            .map(GrantedAuthority::getAuthority)
                            .map(auth -> auth.replaceFirst("^ROLE_", "")) // Downstream expects raw role usually
                            .collect(Collectors.joining(","));

                    ServerHttpRequest finalRequest = strippedExchange.getRequest().mutate()
                            .header(X_AUTHENTICATED_USER_ID, userId)
                            .header(X_AUTHENTICATED_ROLE, role)
                            .build();

                    return strippedExchange.mutate().request(finalRequest).build();
                })
                .defaultIfEmpty(strippedExchange)
                .flatMap(chain::filter);
    }

    @Override
    public int getOrder() {
        return 0; // After security filters (which set the context) but before routing
    }
}
