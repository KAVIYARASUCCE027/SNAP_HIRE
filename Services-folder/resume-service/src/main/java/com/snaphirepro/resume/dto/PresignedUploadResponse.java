package com.snaphirepro.resume.dto;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class PresignedUploadResponse {
    private String uploadUrl;
    private String storageKey;
    private String requiredContentTypeHeader;
}
