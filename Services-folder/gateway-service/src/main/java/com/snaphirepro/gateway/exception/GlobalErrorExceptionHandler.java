package com.snaphirepro.gateway.exception;

import org.springframework.boot.autoconfigure.web.WebProperties;
import org.springframework.boot.autoconfigure.web.reactive.error.AbstractErrorWebExceptionHandler;
import org.springframework.boot.web.error.ErrorAttributeOptions;
import org.springframework.boot.web.reactive.error.ErrorAttributes;
import org.springframework.context.ApplicationContext;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerCodecConfigurer;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.server.*;
import reactor.core.publisher.Mono;
import org.springframework.web.server.ResponseStatusException;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import com.snaphirepro.gateway.filter.CorrelationIdFilter;

@Component
@Order(-2)
public class GlobalErrorExceptionHandler extends AbstractErrorWebExceptionHandler {

    public GlobalErrorExceptionHandler(ErrorAttributes errorAttributes,
                                       WebProperties webProperties,
                                       ApplicationContext applicationContext,
                                       ServerCodecConfigurer serverCodecConfigurer) {
        super(errorAttributes, webProperties.getResources(), applicationContext);
        this.setMessageWriters(serverCodecConfigurer.getWriters());
        this.setMessageReaders(serverCodecConfigurer.getReaders());
    }

    @Override
    protected RouterFunction<ServerResponse> getRoutingFunction(ErrorAttributes errorAttributes) {
        return RouterFunctions.route(RequestPredicates.all(), this::renderErrorResponse);
    }

    private Mono<ServerResponse> renderErrorResponse(ServerRequest request) {
        Throwable error = getError(request);
        HttpStatus status = HttpStatus.INTERNAL_SERVER_ERROR;
        String code = "INTERNAL_ERROR";
        String message = "An unexpected error occurred";

        if (error instanceof ResponseStatusException rse) {
            status = HttpStatus.resolve(rse.getStatusCode().value());
            if (status == null) status = HttpStatus.INTERNAL_SERVER_ERROR;
            message = rse.getReason();
            if (message == null) message = status.getReasonPhrase();
            
            if (status == HttpStatus.NOT_FOUND) {
                code = "ROUTE_NOT_FOUND";
            } else if (status == HttpStatus.SERVICE_UNAVAILABLE || status == HttpStatus.GATEWAY_TIMEOUT || status == HttpStatus.BAD_GATEWAY) {
                code = "DOWNSTREAM_ERROR";
            } else if (status == HttpStatus.UNAUTHORIZED) {
                code = "AUTHENTICATION_ERROR";
            } else if (status == HttpStatus.FORBIDDEN) {
                code = "AUTHORIZATION_ERROR";
            } else if (status == HttpStatus.TOO_MANY_REQUESTS) {
                code = "RATE_LIMIT_EXCEEDED";
            }
        } else if (isUnreachable(error)) {
             status = HttpStatus.SERVICE_UNAVAILABLE;
             code = "DOWNSTREAM_ERROR";
             message = "Service unavailable";
        }

        String correlationId = request.headers().firstHeader(CorrelationIdFilter.CORRELATION_ID_HEADER);
        if (correlationId == null) {
            correlationId = UUID.randomUUID().toString();
        }

        Map<String, Object> errorResponse = new HashMap<>();
        errorResponse.put("timestamp", Instant.now().toString());
        errorResponse.put("status", status.value());
        errorResponse.put("code", code);
        errorResponse.put("message", message);
        errorResponse.put("path", request.path());
        errorResponse.put("traceId", correlationId);

        return ServerResponse.status(status)
                .contentType(MediaType.APPLICATION_JSON)
                .header(CorrelationIdFilter.CORRELATION_ID_HEADER, correlationId)
                .body(BodyInserters.fromValue(errorResponse));
    }

    /**
     * The downstream service could not be reached: nothing is listening (connection refused), or
     * its container isn't running at all, so its hostname doesn't resolve. Either way it is
     * unavailable, not a gateway fault, so the answer is 503 rather than 500. The cause chain is
     * searched because Netty and Spring wrap these.
     */
    static boolean isUnreachable(Throwable error) {
        Throwable t = error;
        for (int depth = 0; t != null && depth < 10; depth++, t = t.getCause()) {
            if (t instanceof java.net.ConnectException || t instanceof java.net.UnknownHostException) {
                return true;
            }
            if (t.getMessage() != null && t.getMessage().contains("Connection refused")) {
                return true;
            }
        }
        return false;
    }
}
