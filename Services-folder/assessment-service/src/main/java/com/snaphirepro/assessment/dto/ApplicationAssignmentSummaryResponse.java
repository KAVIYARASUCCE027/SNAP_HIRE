package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.AssignmentStatus;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;

/** One row of the "Test Assigned" indicator on the recruiter's Applications list — the minimum a
 * recruiter needs to see at a glance without opening the full monitor. */
@Data
@Builder
public class ApplicationAssignmentSummaryResponse {
    private String applicationId;
    private String assignmentId;
    private String templateId;
    private String templateTitle;
    private AssignmentStatus status;
    private Instant scheduledStart;
    private Instant expiryTime;
}
