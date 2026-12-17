package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.annotation.Version;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * The reusable assessment design a recruiter authors once and assigns to many candidates.
 * Sections/questions/coding problems/options/test cases are embedded (this codebase's own
 * convention for a document's owned children with no independent lifecycle — see Interview's
 * embedded participants/statusHistory/feedback) rather than 5 separate top-level collections;
 * MongoDB has no foreign keys, so "AssessmentSection belongs to AssessmentTemplate" is expressed
 * by physical containment, not a join.
 *
 * No `organizationId`/tenant field: this platform has no multi-tenant model anywhere (verified —
 * every other service scopes ownership by `recruiterId` directly, e.g. job-service's
 * `job.recruiterId`). "Belongs to an organization" from the spec is satisfied here by
 * `recruiterId`, exactly like every other recruiter-owned resource in this codebase.
 */
@Data
@Builder
@Document(collection = "assessment_templates")
public class AssessmentTemplate {

    @Id
    private String id;

    /** Spring Data's optimistic-concurrency counter. Every save() includes `{version: N}` in its
     * filter and increments it; a save against a stale in-memory copy (because someone else's
     * write landed first) throws OptimisticLockingFailureException instead of silently
     * overwriting the other write. This is what actually closes the race described on `locked`
     * below — see AssessmentTemplateService#assertMutable and AssessmentAssignmentService for the
     * two sides of it. */
    @Version
    private Long version;

    @Indexed(unique = true)
    private String templateId;

    @Indexed
    private String recruiterId;

    /** Optional — a template can be authored standalone and reused across jobs, or tied to one. */
    @Indexed
    private String jobId;

    private String title;
    private String description;
    private String instructions;

    @Indexed
    private AssessmentTemplateStatus status;

    private Integer durationMinutes;
    @Builder.Default
    private List<String> allowedLanguages = new ArrayList<>();

    private boolean randomizeQuestions;
    private boolean randomizeMcqOptions;
    /** Default attempts a fresh assignment against this template gets, unless the recruiter
     * overrides it per-assignment (see AssessmentAssignment.maxAttempts). */
    private int defaultMaxAttempts;

    @Builder.Default
    private List<AssessmentSection> sections = new ArrayList<>();

    @Builder.Default
    private List<TemplateStatusHistory> statusHistory = new ArrayList<>();

    private String createdBy;

    @CreatedDate
    private Instant createdAt;

    @LastModifiedDate
    private Instant updatedAt;

    private Instant publishedAt;
    private Instant archivedAt;

    /**
     * True once any AssessmentAssignment has ever been created against this template (spec:
     * "Published assessments with existing attempts cannot be silently changed"). An earlier pass
     * at this used a live `assignmentRepository.existsByTemplateId()` query instead of a field
     * here, reasoning that a cached flag could "drift from reality" — that reasoning was right
     * about the failure mode but wrong about the fix: a live read-then-decide check has exactly
     * the same race either way (a concurrent assignment can be created in the gap between the
     * check and this document's eventual save). What actually closes the race is flipping this
     * field via a single atomic, conditional MongoDB update — `{templateId, locked: false} ->
     * {$set: {locked: true}}` — in AssessmentAssignmentService, which cannot interleave with
     * anything (MongoDB guarantees single-document operations are atomic on every deployment
     * topology, standalone or replica set, unlike multi-document transactions which need a
     * replica set). Combined with @Version above: a concurrent template edit that read this field
     * as `false` just before the flip will fail its own save with OptimisticLockingFailureException
     * (translated to 409 by GlobalExceptionHandler) instead of silently overwriting the lock.
     */
    private boolean locked;

    public double totalMarks() {
        return sections.stream()
                .flatMap(s -> s.getQuestions().stream())
                .mapToDouble(AssessmentQuestion::getMarks)
                .sum();
    }

    public int totalQuestionCount() {
        return sections.stream().mapToInt(s -> s.getQuestions().size()).sum();
    }
}
