package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.client.JobServiceClient;
import com.snaphirepro.assessment.client.dto.JobValidationResponse;
import com.snaphirepro.assessment.dto.ApplicationAssignmentSummaryResponse;
import com.snaphirepro.assessment.dto.AssessmentAssignmentResponse;
import com.snaphirepro.assessment.dto.AssignAssessmentRequest;
import com.snaphirepro.assessment.dto.BulkAssignAssessmentRequest;
import com.snaphirepro.assessment.dto.BulkAssignOutcome;
import com.snaphirepro.assessment.dto.PageResponse;
import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.AssignmentStatus;
import com.snaphirepro.assessment.entity.AssignmentStatusHistory;
import com.snaphirepro.assessment.exception.AssessmentNotEligibleException;
import com.snaphirepro.assessment.exception.ResourceNotFoundException;
import com.snaphirepro.assessment.outbox.OutboxEventFactory;
import com.snaphirepro.assessment.repository.AssessmentAssignmentRepository;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import com.mongodb.MongoException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.UUID;

/**
 * Orchestrates assignment creation on top of AssessmentEligibilityService — this class owns
 * "what happens once eligibility is confirmed" (build and persist the AssessmentAssignment,
 * initial status, history entry); it never re-implements or shortcuts any eligibility condition
 * itself. Notification-on-assign is an OutboxEventFactory call inside the same transaction as the
 * assignment save (see assignSingle) — notification-service turns the resulting AssessmentAssigned
 * event into a candidate-facing notification, mirroring interview-service's identical pattern.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AssessmentAssignmentService {

    private final AssessmentEligibilityService eligibilityService;
    private final AssessmentAssignmentRepository assignmentRepository;
    private final AssessmentTemplateRepository templateRepository;
    private final JobServiceClient jobServiceClient;
    private final AssessmentAssignmentMapper mapper;
    private final MongoTemplate mongoTemplate;
    private final TransactionTemplate transactionTemplate;
    private final OutboxEventFactory outboxEventFactory;

    private static final int MAX_TRANSIENT_TRANSACTION_RETRIES = 5;

    /**
     * Deliberately programmatic (TransactionTemplate), not {@code @Transactional} — this needs to
     * retry the ENTIRE transaction on a MongoDB TransientTransactionError, and a declarative
     * annotation has no hook for "catch this, then run a fresh transaction again." Real-MongoDB
     * testing during the Phase 3/4 closure pass proved this isn't theoretical: when two different
     * candidates are assigned to the same not-yet-locked template at genuinely the same moment
     * (two concurrent requests, or a burst from bulkAssign against a template that just got
     * published), both transactions try to write the SAME template document's lock flip, and
     * MongoDB's transaction concurrency control aborts one of them with a retryable WriteConflict
     * rather than silently serializing the two — the aborted side must retry with a fresh
     * transaction, not treat the conflict as a real failure. A `TransactionTemplate` call also
     * sidesteps Spring AOP's self-invocation gap (an `@Transactional` method called via `this.`
     * from elsewhere in this same class, as bulkAssign does, never actually goes through the
     * proxy) — every call here gets a genuine transaction regardless of how it was invoked.
     *
     * The lock-flip itself is written to be safe even without a surrounding transaction (a lone
     * atomic single-document conditional update, order deliberately lock-then-assign — see
     * AssessmentTemplate.locked's Javadoc), so correctness never actually depends on this retry
     * wrapper being present; it's what turns a legitimate, expected MongoDB conflict into a
     * successful assignment instead of a spurious failure for the caller who lost the race.
     */
    public AssessmentAssignmentResponse assignSingle(AssignAssessmentRequest request, String recruiterId, boolean isAdmin) {
        validateSchedule(request.getScheduledStart(), request.getExpiryTime());

        for (int attempt = 1; attempt <= MAX_TRANSIENT_TRANSACTION_RETRIES; attempt++) {
            try {
                int attemptNumber = attempt;
                return transactionTemplate.execute(status -> {
                    EligibleAssignmentContext context = eligibilityService.checkEligibleForAssignment(
                            request.getTemplateId(), request.getApplicationId(), recruiterId, isAdmin);

                    // Lock BEFORE creating the assignment, never after: if this step succeeds but
                    // the assignment save below fails for some unrelated reason, the template is
                    // left locked with no assignment behind it — a minor, recoverable
                    // inconvenience (clone to keep editing). The reverse ordering would leave a
                    // real assignment behind an UNLOCKED template, which is the actual security
                    // property being protected here.
                    lockTemplate(context.getTemplate().getTemplateId());

                    AssessmentAssignment assignment = buildAssignment(context, request, recruiterId);
                    assignmentRepository.save(assignment);

                    // Same transaction as the assignment save above — see OutboxEventFactory's
                    // Javadoc for why. notification-service turns this into the candidate's
                    // "New assessment assigned" notification once OutboxPublisher reaches RabbitMQ.
                    JobValidationResponse job = safeGetJob(assignment.getJobId());
                    String correlationId = MDC.get("X-Correlation-ID") != null ? MDC.get("X-Correlation-ID") : UUID.randomUUID().toString();
                    outboxEventFactory.saveAssessmentAssignedEvent(
                            assignment, context.getTemplate().getTitle(), job != null ? job.getTitle() : null, correlationId, recruiterId);

                    log.info("Assessment {} assigned to candidate {} (application {}) by recruiter {}{}",
                            assignment.getTemplateId(), assignment.getCandidateId(), assignment.getApplicationId(), recruiterId,
                            attemptNumber > 1 ? " (succeeded after " + attemptNumber + " attempts)" : "");

                    return mapper.toResponse(assignment, context.getTemplate(), job);
                });
            } catch (RuntimeException ex) {
                if (isTransientTransactionError(ex) && attempt < MAX_TRANSIENT_TRANSACTION_RETRIES) {
                    log.warn("Transient MongoDB transaction conflict assigning application {} to template {} (attempt {}/{}) — retrying",
                            request.getApplicationId(), request.getTemplateId(), attempt, MAX_TRANSIENT_TRANSACTION_RETRIES);
                    // A short, jittered backoff before retrying — without it, two threads that
                    // just collided tend to immediately collide again: each retries the instant
                    // its transaction aborts, which (confirmed while testing this fix against a
                    // real MongoDB replica set) tends to land the retry squarely inside the other
                    // side's still-in-flight transaction, repeatedly, rather than after it commits.
                    sleepBriefly(attempt);
                    continue;
                }
                throw ex;
            }
        }
        // Unreachable: the loop above always either returns or throws.
        throw new IllegalStateException("assignSingle retry loop exited without returning or throwing");
    }

    /** Small randomized backoff between transient-transaction-error retries — increasing with the
     * attempt number so two colliding transactions are unlikely to keep landing on each other on
     * every retry (see the caller's comment for why this is not just theoretical caution). */
    private static void sleepBriefly(int attempt) {
        try {
            Thread.sleep(10L * attempt + java.util.concurrent.ThreadLocalRandom.current().nextInt(20));
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
        }
    }

    /** True if the given exception (at any depth in its cause chain) is a MongoDB driver
     * exception carrying the "TransientTransactionError" label — MongoDB's own signal that the
     * whole transaction should simply be retried, not treated as a real failure. Spring wraps the
     * underlying {@code com.mongodb.MongoException} in its own DataAccessException hierarchy
     * (e.g. UncategorizedMongoDbException), so the label has to be checked on the unwrapped cause. */
    private static boolean isTransientTransactionError(Throwable ex) {
        for (Throwable cause = ex; cause != null; cause = cause.getCause()) {
            if (cause instanceof MongoException mongoException
                    && mongoException.hasErrorLabel(MongoException.TRANSIENT_TRANSACTION_ERROR_LABEL)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Atomically flips `AssessmentTemplate.locked` from false to true in one MongoDB operation —
     * `updateFirst` with the precondition baked into the query itself, so there is no read-then-
     * write gap for a concurrent request to land in. Idempotent: if the template is already
     * locked (the normal case — the same template gets assigned to many candidates), the filter
     * matches zero documents and this is a harmless no-op, not an error.
     */
    private void lockTemplate(String templateId) {
        Query query = Query.query(Criteria.where("templateId").is(templateId).and("locked").is(false));
        Update update = new Update().set("locked", true).inc("version", 1L);
        mongoTemplate.updateFirst(query, update, AssessmentTemplate.class);
    }

    /**
     * Each applicationId is independently re-checked through the same eligibility gate as a
     * single assignment — bulk assignment is a convenience wrapper, not a separate, looser path.
     * One ineligible or already-assigned candidate fails only their own row.
     */
    @Transactional
    public List<BulkAssignOutcome> bulkAssign(BulkAssignAssessmentRequest request, String recruiterId, boolean isAdmin) {
        validateSchedule(request.getScheduledStart(), request.getExpiryTime());

        List<BulkAssignOutcome> outcomes = new ArrayList<>();
        for (String applicationId : request.getApplicationIds()) {
            try {
                AssignAssessmentRequest single = new AssignAssessmentRequest();
                single.setTemplateId(request.getTemplateId());
                single.setApplicationId(applicationId);
                single.setScheduledStart(request.getScheduledStart());
                single.setExpiryTime(request.getExpiryTime());
                single.setMaxAttempts(request.getMaxAttempts());

                AssessmentAssignmentResponse response = assignSingle(single, recruiterId, isAdmin);
                outcomes.add(BulkAssignOutcome.builder()
                        .applicationId(applicationId).success(true).assignment(response).build());
            } catch (ResourceNotFoundException e) {
                outcomes.add(failure(applicationId, "NOT_FOUND", e.getMessage()));
            } catch (AccessDeniedException e) {
                outcomes.add(failure(applicationId, "FORBIDDEN", e.getMessage()));
            } catch (AssessmentNotEligibleException e) {
                outcomes.add(failure(applicationId, "NOT_ELIGIBLE", e.getMessage()));
            }
        }
        return outcomes;
    }

    /** Ownership is enforced by the query itself (candidateId is the authenticated caller's own
     * id, never a value read from the request) — a candidate can never list or page into another
     * candidate's assignments by any parameter they control. */
    public PageResponse<AssessmentAssignmentResponse> getMyAssignments(String candidateId, Pageable pageable) {
        Page<AssessmentAssignment> page = assignmentRepository.findByCandidateId(candidateId, pageable);
        List<AssessmentAssignmentResponse> content = page.getContent().stream()
                .map(a -> mapper.toResponse(a, templateRepository.findByTemplateId(a.getTemplateId()).orElse(null), safeGetJob(a.getJobId())))
                .toList();

        return PageResponse.<AssessmentAssignmentResponse>builder()
                .content(content)
                .page(page.getNumber())
                .size(page.getSize())
                .totalElements(page.getTotalElements())
                .totalPages(page.getTotalPages())
                .build();
    }

    /**
     * A single assignment by id — candidates can only fetch their OWN assignment (checked here,
     * not just at the route level), so changing the id in the URL/API request never reveals
     * another candidate's assessment. Recruiters/admins may fetch any assignment for a template
     * they own; that ownership check happens in the controller layer via the recruiter-scoped
     * template lookup, kept separate so this method has exactly one responsibility.
     */
    public AssessmentAssignmentResponse getAssignmentForCandidate(String assignmentId, String candidateId) {
        AssessmentAssignment assignment = assignmentRepository.findByAssignmentId(assignmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Assignment not found: " + assignmentId));

        if (!assignment.getCandidateId().equals(candidateId)) {
            // 404, not 403 — never confirm to a candidate that an assignment id belonging to
            // someone else exists at all (same enumeration-prevention convention this whole
            // codebase already applies to resume-service/application-service).
            throw new ResourceNotFoundException("Assignment not found: " + assignmentId);
        }

        AssessmentTemplate template = templateRepository.findByTemplateId(assignment.getTemplateId()).orElse(null);
        return mapper.toResponse(assignment, template, safeGetJob(assignment.getJobId()));
    }

    /**
     * Backs the "Test Assigned" indicator on the recruiter's Applications list: for the given
     * applicationIds, which already have an assessment assignment, and what's its current status.
     * Ownership is the assigning recruiter (never the whole platform's assignments) — ADMIN sees
     * all. When an application has been assigned more than one template over time (a retake on a
     * fresh template, say), the most recently created one wins, matching what the candidate's own
     * Assessments page would show as their current test.
     */
    public List<ApplicationAssignmentSummaryResponse> getAssignmentSummariesForApplications(
            List<String> applicationIds, String recruiterId, boolean isAdmin) {
        if (applicationIds == null || applicationIds.isEmpty()) {
            return List.of();
        }
        List<AssessmentAssignment> assignments = assignmentRepository.findByApplicationIdIn(applicationIds).stream()
                .filter(a -> isAdmin || recruiterId.equals(a.getAssignedByRecruiterId()))
                .collect(Collectors.groupingBy(AssessmentAssignment::getApplicationId,
                        Collectors.collectingAndThen(Collectors.toList(),
                                list -> list.stream().max(Comparator.comparing(AssessmentAssignment::getCreatedAt)).orElseThrow())))
                .values().stream().toList();

        Map<String, String> templateTitles = templateRepository
                .findByTemplateIdIn(assignments.stream().map(AssessmentAssignment::getTemplateId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(AssessmentTemplate::getTemplateId, AssessmentTemplate::getTitle));

        return assignments.stream()
                .map(a -> ApplicationAssignmentSummaryResponse.builder()
                        .applicationId(a.getApplicationId())
                        .assignmentId(a.getAssignmentId())
                        .templateId(a.getTemplateId())
                        .templateTitle(templateTitles.get(a.getTemplateId()))
                        .status(a.getStatus())
                        .scheduledStart(a.getScheduledStart())
                        .expiryTime(a.getExpiryTime())
                        .build())
                .toList();
    }

    private AssessmentAssignment buildAssignment(EligibleAssignmentContext context, AssignAssessmentRequest request, String recruiterId) {
        int maxAttempts = request.getMaxAttempts() != null ? request.getMaxAttempts() : context.getTemplate().getDefaultMaxAttempts();
        if (maxAttempts < 1) {
            maxAttempts = 1;
        }

        AssignmentStatus initialStatus = request.getScheduledStart().isAfter(Instant.now())
                ? AssignmentStatus.ASSIGNED
                : AssignmentStatus.AVAILABLE;

        return AssessmentAssignment.builder()
                .assignmentId(UUID.randomUUID().toString())
                .templateId(context.getTemplate().getTemplateId())
                .jobId(context.getApplication().getJobId())
                .applicationId(context.getApplication().getApplicationId())
                .candidateId(context.getApplication().getCandidateId())
                .candidateName(context.getApplication().getCandidateName())
                .candidateEmail(context.getApplication().getCandidateEmail())
                .assignedByRecruiterId(recruiterId)
                .status(initialStatus)
                .scheduledStart(request.getScheduledStart())
                .expiryTime(request.getExpiryTime())
                .maxAttempts(maxAttempts)
                .attemptsUsed(0)
                .resultReleased(false)
                .statusHistory(new ArrayList<>(List.of(AssignmentStatusHistory.builder()
                        .from(null).to(initialStatus).changedBy(recruiterId).changedAt(Instant.now()).build())))
                .build();
    }

    private void validateSchedule(Instant scheduledStart, Instant expiryTime) {
        if (!expiryTime.isAfter(scheduledStart)) {
            throw new AssessmentNotEligibleException("expiryTime must be after scheduledStart");
        }
    }

    /** Job enrichment (title, for display) is best-effort — a transient job-service hiccup should
     * degrade the response's jobTitle to null, never fail the whole request; unlike the strict
     * ownership check inside AssessmentEligibilityService, this is display data, not a security
     * decision. */
    private JobValidationResponse safeGetJob(String jobId) {
        try {
            return jobServiceClient.getJob(jobId);
        } catch (Exception e) {
            log.warn("Could not enrich assignment with job details for jobId={}: {}", jobId, e.getMessage());
            return null;
        }
    }

    private BulkAssignOutcome failure(String applicationId, String code, String message) {
        return BulkAssignOutcome.builder().applicationId(applicationId).success(false).errorCode(code).errorMessage(message).build();
    }
}
