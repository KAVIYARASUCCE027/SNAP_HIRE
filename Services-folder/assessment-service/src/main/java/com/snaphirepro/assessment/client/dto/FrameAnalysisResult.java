package com.snaphirepro.assessment.client.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** proctoring-service POST /analyze/frame response. Null counts mean that detector is unavailable. */
@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class FrameAnalysisResult {
    private Integer personCount;
    private Boolean phoneDetected;
    private Integer faceCount;
    private String gaze;
    private boolean identityChecked;
    private Boolean identityMatched;
    private Double identityDistance;
    private List<Violation> violations = new ArrayList<>();
    private Integer processingMs;

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class Violation {
        private String type;
        private String severity;
        private String message;
    }
}
