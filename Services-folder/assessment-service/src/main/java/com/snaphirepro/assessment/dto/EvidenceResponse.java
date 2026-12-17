package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.ProctoringEvidence;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.Base64;

/** An evidence image as a data URL — the monitor page loads it through its authenticated API
 * client, since a plain img-src request could not carry the bearer token. */
@Data
@Builder
public class EvidenceResponse {
    private String evidenceId;
    private ProctoringEvidence.Kind kind;
    private Instant capturedAt;
    private String dataUrl;

    public static EvidenceResponse from(ProctoringEvidence evidence) {
        return EvidenceResponse.builder()
                .evidenceId(evidence.getEvidenceId())
                .kind(evidence.getKind())
                .capturedAt(evidence.getCapturedAt())
                .dataUrl("data:" + evidence.getContentType() + ";base64," + Base64.getEncoder().encodeToString(evidence.getData()))
                .build();
    }
}
