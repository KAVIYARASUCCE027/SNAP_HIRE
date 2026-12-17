package com.snaphirepro.application.dto;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class ErrorResponse {
    private String timestamp;
    private int status;
    private String code;
    private String message;
    private String path;
    private String traceId;
}
