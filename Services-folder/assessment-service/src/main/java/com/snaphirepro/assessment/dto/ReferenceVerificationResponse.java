package com.snaphirepro.assessment.dto;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class ReferenceVerificationResponse {
    private boolean accepted;
    /** Why the photo was rejected, phrased for the candidate. Null when accepted. */
    private String reason;
    private boolean identityVerificationAvailable;
}
