package com.snaphirepro.resume.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class ConfirmUploadRequest {

    @NotBlank(message = "storageKey is required")
    private String storageKey;

    @NotBlank(message = "originalFilename is required")
    private String originalFilename;

    @NotBlank(message = "contentType is required")
    private String contentType;

    private Long fileSize;
    private String title;
}
