package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.ProctoringEventType;
import com.snaphirepro.assessment.entity.ProctoringSeverity;
import lombok.Builder;
import lombok.Data;

import java.util.List;

/**
 * Returned for every frame upload and browser event, so the exam page learns in one round trip
 * what was detected, whether the recruiter sent a warning, and whether the attempt is still running.
 */
@Data
@Builder
public class ProctoringFeedbackResponse {
    private AttemptStatus attemptStatus;
    private Long remainingSeconds;
    private boolean terminated;
    private String terminationReason;
    private List<ViolationNotice> violations;
    private List<String> recruiterWarnings;

    @Data
    @Builder
    public static class ViolationNotice {
        private ProctoringEventType type;
        private ProctoringSeverity severity;
        private String message;
    }
}
