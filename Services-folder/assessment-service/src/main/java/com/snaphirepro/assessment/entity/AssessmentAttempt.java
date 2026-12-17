package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * One concrete, timed, proctored run at an AssessmentAssignment. `scheduledDeadline` is computed and
 * stored ONCE when the attempt becomes ACTIVE (server clock, server duration) and never recomputed
 * from anything the client sends — this is the entire mechanism behind "refresh doesn't reset the
 * timer" and "device clock changes don't affect the timer": every remaining-time check is
 * `scheduledDeadline - Instant.now()` on the server, and the client only ever displays what the
 * server last told it.
 *
 * Lifecycle (see AssessmentAttemptService):
 *   NOT_STARTED  created once the candidate consents; identity verification (reference photo) is
 *                pending and the timer has NOT started yet
 *   ACTIVE       verification passed and the candidate began — deadline fixed, answers accepted
 *   SUBMITTING   transient claim while a submission is being finalised (blocks late answer saves)
 *   SUBMITTED    by the candidate, or automatically when time ran out (see submissionType)
 *   TERMINATED   ended by the recruiter or by proctoring; answers so far are kept for review
 *
 * Proctoring records (ProctoringSession/Event/Evidence) live in their own collections keyed by
 * attemptId — a frame arrives every few seconds, so they must never force a rewrite of this document.
 */
@Data
@Builder
@Document(collection = "assessment_attempts")
public class AssessmentAttempt {

    @Id
    private String id;

    @Indexed(unique = true)
    private String attemptId;

    @Indexed
    private String assignmentId;

    @Indexed
    private String templateId;

    @Indexed
    private String candidateId;

    private int attemptNumber;

    @Indexed
    private AttemptStatus status;

    private Instant startedAt;
    /** Server-authoritative deadline — see class-level note. */
    @Indexed
    private Instant scheduledDeadline;
    private Instant submittedAt;
    private SubmissionType submissionType;

    private Instant verificationCompletedAt;
    private Instant consentGivenAt;
    private String verificationResultId;
    private String consentRecordId;

    /** Question ids in the order this candidate sees them — shuffled once at attempt creation when
     * the template asks for randomized questions, then stable across refreshes. */
    @Builder.Default
    private List<String> questionOrder = new ArrayList<>();

    /** questionId -> latest saved answer. A map rather than a list so a single answer is saved with
     * one atomic `$set answers.<questionId>` — concurrent autosaves of different questions never
     * overwrite each other. questionIds are server-generated UUIDs, safe as field names. */
    @Builder.Default
    private Map<String, CandidateAnswer> answers = new HashMap<>();

    /** questionId -> the judged code of a coding/debugging question: the candidate's latest
     * "Submit", replaced when the attempt ends by a judgement of the final code if that differs.
     * Saved with one `$set codeEvaluations.<questionId>`, like answers. May be null on attempts
     * stored before code execution existed. */
    @Builder.Default
    private Map<String, CodeEvaluation> codeEvaluations = new HashMap<>();

    /** Filled in at submission for the automatically graded questions: single/multiple choice, and
     * coding/debugging judged against their test cases. SQL and descriptive answers, and code the
     * runner could not judge, are counted in pendingManualReviewCount. */
    private Double autoScore;
    private Double autoGradableMarks;
    private Double totalMarks;
    private Integer pendingManualReviewCount;

    @CreatedDate
    private Instant createdAt;

    @LastModifiedDate
    private Instant updatedAt;

    private String terminationReason;
    /** Recruiter id, or "system:proctoring" for an automatic termination. */
    private String terminatedBy;
}
