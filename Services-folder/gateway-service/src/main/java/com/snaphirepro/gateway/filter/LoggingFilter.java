package com.snaphirepro.gateway.filter;

import lombok.extern.slf4j.Slf4j;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.cloud.gateway.route.Route;
import org.springframework.core.Ordered;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import static org.springframework.cloud.gateway.support.ServerWebExchangeUtils.GATEWAY_ROUTE_ATTR;

@Slf4j
@Component
public class LoggingFilter implements GlobalFilter, Ordered {

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        String correlationId = exchange.getRequest().getHeaders().getFirst(CorrelationIdFilter.CORRELATION_ID_HEADER);
        String path = exchange.getRequest().getURI().getPath();
        String method = exchange.getRequest().getMethod().name();

        long startTime = System.currentTimeMillis();

        return chain.filter(exchange).doOnSuccess(v -> logResponse(exchange, correlationId, method, path, startTime))
                                     .doOnError(t -> logError(exchange, correlationId, method, path, startTime, t));
    }

    private void logResponse(ServerWebExchange exchange, String correlationId, String method, String path, long startTime) {
        long duration = System.currentTimeMillis() - startTime;
        int statusCode = exchange.getResponse().getStatusCode() != null ? 
                         exchange.getResponse().getStatusCode().value() : 200;
        Route route = exchange.getAttribute(GATEWAY_ROUTE_ATTR);
        String routeId = route != null ? route.getId() : "unknown";

        log.info("REQUEST method={} path={} correlationId={} route={} | RESPONSE status={} durationMs={}",
                method, path, correlationId, routeId, statusCode, duration);
    }

    private void logError(ServerWebExchange exchange, String correlationId, String method, String path, long startTime, Throwable t) {
        long duration = System.currentTimeMillis() - startTime;
        Route route = exchange.getAttribute(GATEWAY_ROUTE_ATTR);
        String routeId = route != null ? route.getId() : "unknown";

        log.error("REQUEST method={} path={} correlationId={} route={} | RESPONSE status=ERROR durationMs={} error=\"{}\"",
                method, path, correlationId, routeId, duration, t.getMessage());
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }
}
