package com.snaphirepro.assessment.client.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.Data;

import java.util.List;

/** proctoring-service POST /analyze/reference response. */
@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class ReferenceAnalysisResult {
    private boolean accepted;
    private String reason;
    private Integer faceCount;
    /** 128-d face encoding; null when face recognition isn't available in proctoring-service. */
    private List<Double> encoding;
    private boolean identityVerificationAvailable;
    private Integer processingMs;
}
