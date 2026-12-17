package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.SubmissionType;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;

/** Deliberately no score — results reach candidates separately (AssessmentAssignment.resultReleased). */
@Data
@Builder
public class AttemptSubmissionResponse {
    private String attemptId;
    private AttemptStatus status;
    private SubmissionType submissionType;
    private Instant submittedAt;
    private int answeredCount;
    private int totalQuestions;
    private String terminationReason;
}
