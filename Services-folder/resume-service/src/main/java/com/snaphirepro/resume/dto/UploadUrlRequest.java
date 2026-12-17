package com.snaphirepro.resume.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class UploadUrlRequest {

    @NotBlank(message = "filename is required")
    private String filename;

    @NotBlank(message = "contentType is required")
    private String contentType;
}
