package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Connects one AssessmentTemplate to one candidate's job Application, created only by
 * AssessmentEligibilityService after every ATS-eligibility condition is independently re-verified
 * server-side (never trusting eligibility computed on the frontend). This is what the candidate's
 * Assessments page lists, and what AttemptLifecycleService checks before creating a real
 * AssessmentAttempt.
 *
 * Deliberately no unique DB constraint on (templateId, applicationId): a CANCELLED assignment
 * must not permanently block a legitimate re-assignment later. "No duplicate ACTIVE assignment"
 * (spec requirement) is instead enforced as a live query in the service layer — see
 * AssessmentEligibilityService#assertNoDuplicateActiveAssignment — which is the correct check
 * (only non-terminal assignments count as duplicates), not something a static unique index alone
 * could express.
 */
@Data
@Builder
@Document(collection = "assessment_assignments")
@CompoundIndexes({
    @CompoundIndex(name = "template_candidate_idx", def = "{'templateId': 1, 'candidateId': 1}")
})
public class AssessmentAssignment {

    @Id
    private String id;

    @Indexed(unique = true)
    private String assignmentId;

    @Indexed
    private String templateId;

    @Indexed
    private String jobId;

    @Indexed
    private String applicationId;

    @Indexed
    private String candidateId;

    /** Display-only snapshot taken from application-service at assignment time, so the live
     * proctoring monitor can list candidates without a user-service call per row. */
    private String candidateName;
    private String candidateEmail;

    @Indexed
    private String assignedByRecruiterId;

    @Indexed
    private AssignmentStatus status;

    private Instant scheduledStart;
    private Instant expiryTime;

    private int maxAttempts;
    private int attemptsUsed;

    /** Result visibility gate — recruiter controls when a candidate can see their evaluated score,
     * independent of AssignmentStatus itself reaching EVALUATED. */
    private boolean resultReleased;

    @Builder.Default
    private List<AssignmentStatusHistory> statusHistory = new ArrayList<>();

    @CreatedDate
    private Instant createdAt;

    @LastModifiedDate
    private Instant updatedAt;

    private Instant cancelledAt;

    public boolean hasRemainingAttempts() {
        return attemptsUsed < maxAttempts;
    }

    public boolean isTerminal() {
        return status == AssignmentStatus.EXPIRED || status == AssignmentStatus.CANCELLED
                || status == AssignmentStatus.EVALUATED;
    }
}
