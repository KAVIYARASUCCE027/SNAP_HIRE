package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.AssessmentTemplateStatus;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;

@Data
@Builder
public class MonitorOverviewResponse {
    private String templateId;
    private String title;
    private AssessmentTemplateStatus templateStatus;
    private Integer durationMinutes;
    private int totalQuestions;
    private double totalMarks;
    private int frameIntervalSeconds;
    private Instant serverTime;
    private Summary summary;
    private List<MonitorCandidateResponse> candidates;

    @Data
    @Builder
    public static class Summary {
        private int assigned;
        private int notStarted;
        private int verifying;
        private int live;
        private int completed;
        private int terminated;
        /** Candidates whose risk level is HIGH. */
        private int flagged;
    }
}
