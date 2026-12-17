package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.config.ProctoringProperties;
import com.snaphirepro.assessment.dto.AttemptSubmissionResponse;
import com.snaphirepro.assessment.dto.AttemptWorkspaceResponse;
import com.snaphirepro.assessment.dto.SaveAnswerRequest;
import com.snaphirepro.assessment.dto.SaveAnswerResponse;
import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.AssessmentQuestion;
import com.snaphirepro.assessment.entity.AssessmentQuestionCandidateView;
import com.snaphirepro.assessment.entity.AssessmentSection;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.AssignmentStatus;
import com.snaphirepro.assessment.entity.AssignmentStatusHistory;
import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.CandidateAnswer;
import com.snaphirepro.assessment.entity.CodeEvaluation;
import com.snaphirepro.assessment.entity.ProctoringSession;
import com.snaphirepro.assessment.entity.QuestionOptionCandidateView;
import com.snaphirepro.assessment.entity.SubmissionType;
import com.snaphirepro.assessment.exception.AssessmentNotEligibleException;
import com.snaphirepro.assessment.exception.InvalidAssessmentStateException;
import com.snaphirepro.assessment.exception.ResourceNotFoundException;
import com.snaphirepro.assessment.repository.AssessmentAssignmentRepository;
import com.snaphirepro.assessment.repository.AssessmentAttemptRepository;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import com.snaphirepro.assessment.repository.ProctoringSessionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import java.util.Set;
import java.util.UUID;

/**
 * The candidate's side of taking an assessment, with every rule enforced server-side:
 *
 *   start   (consent)          -> NOT_STARTED attempt; assignment VERIFICATION_PENDING. The timer
 *                                 has not started — a failed verification photo costs no time.
 *   verify  (ProctoringService) -> reference face stored, verificationCompletedAt set
 *   begin                      -> ACTIVE; deadline = now + duration, capped at the assignment's
 *                                 expiry; attemptsUsed++; assignment IN_PROGRESS
 *   answer                     -> atomic per-question save, accepted only while ACTIVE and before
 *                                 the deadline
 *   submit / time out / terminate -> finalizeAttempt: objective and coding questions scored, assignment
 *                                 SUBMITTED / AUTO_SUBMITTED / TERMINATED
 *
 * Ownership: every candidate-facing lookup matches the attempt's candidateId against the token's
 * user id and answers 404 on a mismatch — the same enumeration-safe convention as
 * AssessmentAssignmentService#getAssignmentForCandidate.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AssessmentAttemptService {

    public static final String SYSTEM_ACTOR = "system:assessment-service";

    private static final Set<AssignmentStatus> CLOSED_ASSIGNMENT_STATUSES = EnumSet.of(
            AssignmentStatus.EXPIRED, AssignmentStatus.CANCELLED, AssignmentStatus.EVALUATED, AssignmentStatus.TERMINATED);
    private static final List<AttemptStatus> OPEN_ATTEMPT_STATUSES = List.of(AttemptStatus.NOT_STARTED, AttemptStatus.ACTIVE);
    /** Only reached if a template somehow has no duration — publish validation requires one. */
    private static final int FALLBACK_DURATION_MINUTES = 60;

    private final AssessmentAssignmentRepository assignmentRepository;
    private final AssessmentAttemptRepository attemptRepository;
    private final AssessmentTemplateRepository templateRepository;
    private final ProctoringSessionRepository sessionRepository;
    private final AttemptScoringService scoringService;
    private final ProctoringRecorder proctoringRecorder;
    private final ProctoringProperties proctoringProperties;
    private final MongoTemplate mongoTemplate;
    private final CodeExecutionService codeExecutionService;

    // ============================================================
    // Candidate API
    // ============================================================

    /** Resumes the open attempt if there is one; otherwise creates a NOT_STARTED attempt. */
    public AttemptWorkspaceResponse startOrResume(String assignmentId, String candidateId, boolean consentGiven) {
        AssessmentAssignment assignment = getOwnedAssignment(assignmentId, candidateId);
        Instant now = Instant.now();

        var open = attemptRepository.findFirstByAssignmentIdAndStatusInOrderByAttemptNumberDesc(assignmentId, OPEN_ATTEMPT_STATUSES);
        if (open.isPresent()) {
            AssessmentAttempt attempt = refreshIfExpired(open.get());
            if (attempt.getStatus() == AttemptStatus.ACTIVE) {
                return buildWorkspace(attempt, assignment);
            }
            if (attempt.getStatus() == AttemptStatus.NOT_STARTED) {
                assertWindowOpen(assignment, now);
                return buildWorkspace(attempt, assignment);
            }
            assignment = getAssignment(assignmentId); // the expired attempt just changed its status
        }

        if (!consentGiven) {
            throw new AssessmentNotEligibleException("You must accept the proctoring terms before starting this assessment.");
        }
        assertCanStartNewAttempt(assignment, now);

        AssessmentTemplate template = getTemplate(assignment.getTemplateId());
        String attemptId = UUID.randomUUID().toString();
        AssessmentAttempt attempt = AssessmentAttempt.builder()
                .attemptId(attemptId)
                .assignmentId(assignment.getAssignmentId())
                .templateId(template.getTemplateId())
                .candidateId(candidateId)
                .attemptNumber(assignment.getAttemptsUsed() + 1)
                .status(AttemptStatus.NOT_STARTED)
                .consentGivenAt(now)
                .questionOrder(buildQuestionOrder(template, new Random()))
                .answers(new HashMap<>())
                .build();
        attemptRepository.save(attempt);
        proctoringRecorder.ensureSession(attempt);
        transitionAssignment(assignment.getAssignmentId(), AssignmentStatus.VERIFICATION_PENDING, candidateId);

        log.info("Attempt {} created for assignment {} (candidate {})", attemptId, assignmentId, candidateId);
        return buildWorkspace(attempt, getAssignment(assignmentId));
    }

    public AttemptWorkspaceResponse begin(String attemptId, String candidateId) {
        AssessmentAttempt attempt = refreshIfExpired(getOwnedAttempt(attemptId, candidateId));
        AssessmentAssignment assignment = getAssignment(attempt.getAssignmentId());

        if (attempt.getStatus() == AttemptStatus.ACTIVE) {
            return buildWorkspace(attempt, assignment);
        }
        if (attempt.getStatus() != AttemptStatus.NOT_STARTED) {
            throw new InvalidAssessmentStateException("This attempt has already ended.");
        }
        if (attempt.getVerificationCompletedAt() == null) {
            throw new InvalidAssessmentStateException("Complete identity verification before starting the assessment.");
        }

        Instant now = Instant.now();
        assertCanStartNewAttempt(assignment, now);
        AssessmentTemplate template = getTemplate(attempt.getTemplateId());
        Instant deadline = computeDeadline(now, template.getDurationMinutes(), assignment.getExpiryTime());

        AssessmentAttempt activated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("attemptId").is(attemptId).and("status").is(AttemptStatus.NOT_STARTED)),
                new Update().set("status", AttemptStatus.ACTIVE).set("startedAt", now).set("scheduledDeadline", deadline).set("updatedAt", now),
                FindAndModifyOptions.options().returnNew(true),
                AssessmentAttempt.class);
        if (activated == null) {
            // Lost a race with a concurrent begin (double click) — fine if that one succeeded.
            AssessmentAttempt current = getOwnedAttempt(attemptId, candidateId);
            if (current.getStatus() == AttemptStatus.ACTIVE) {
                return buildWorkspace(current, assignment);
            }
            throw new InvalidAssessmentStateException("This attempt can no longer be started.");
        }

        mongoTemplate.updateFirst(Query.query(Criteria.where("assignmentId").is(assignment.getAssignmentId())),
                new Update().inc("attemptsUsed", 1), AssessmentAssignment.class);
        transitionAssignment(assignment.getAssignmentId(), AssignmentStatus.IN_PROGRESS, candidateId);

        log.info("Attempt {} started by candidate {}, deadline {}", attemptId, candidateId, deadline);
        return buildWorkspace(activated, getAssignment(assignment.getAssignmentId()));
    }

    public AttemptWorkspaceResponse getWorkspace(String attemptId, String candidateId) {
        AssessmentAttempt attempt = refreshIfExpired(getOwnedAttempt(attemptId, candidateId));
        return buildWorkspace(attempt, getAssignment(attempt.getAssignmentId()));
    }

    public SaveAnswerResponse saveAnswer(String attemptId, String candidateId, SaveAnswerRequest request) {
        AssessmentAttempt attempt = refreshIfExpired(getOwnedAttempt(attemptId, candidateId));
        if (attempt.getStatus() != AttemptStatus.ACTIVE) {
            throw new InvalidAssessmentStateException("This attempt is no longer accepting answers.");
        }
        if (!attempt.getQuestionOrder().contains(request.getQuestionId())) {
            throw new ResourceNotFoundException("Question not found in this assessment: " + request.getQuestionId());
        }

        Instant now = Instant.now();
        CandidateAnswer answer = CandidateAnswer.builder()
                .selectedOptionIds(request.getSelectedOptionIds() != null
                        ? new ArrayList<>(new LinkedHashSet<>(request.getSelectedOptionIds())) : new ArrayList<>())
                .textAnswer(request.getTextAnswer())
                .code(request.getCode())
                .language(request.getLanguage())
                .savedAt(now)
                .build();

        // The status and deadline are part of the filter, so an answer racing a submission or the
        // deadline is rejected by MongoDB itself rather than by the stale check above.
        long matched = mongoTemplate.updateFirst(
                Query.query(Criteria.where("attemptId").is(attemptId)
                        .and("candidateId").is(candidateId)
                        .and("status").is(AttemptStatus.ACTIVE)
                        .and("scheduledDeadline").gt(now)),
                new Update().set("answers." + request.getQuestionId(), answer).set("updatedAt", now),
                AssessmentAttempt.class).getMatchedCount();
        if (matched == 0) {
            throw new InvalidAssessmentStateException("Time is up — this attempt is no longer accepting answers.");
        }

        return SaveAnswerResponse.builder()
                .questionId(request.getQuestionId())
                .savedAt(now)
                .remainingSeconds(remainingSeconds(attempt, now))
                .build();
    }

    public AttemptSubmissionResponse submit(String attemptId, String candidateId) {
        AssessmentAttempt attempt = refreshIfExpired(getOwnedAttempt(attemptId, candidateId));
        if (attempt.getStatus() == AttemptStatus.NOT_STARTED) {
            throw new InvalidAssessmentStateException("This attempt has not started yet.");
        }
        if (attempt.getStatus() == AttemptStatus.ACTIVE) {
            attempt = finalizeAttempt(attemptId, SubmissionType.CANDIDATE, candidateId, null);
        }
        // Already SUBMITTED/TERMINATED: submitting again is a harmless no-op that reports the outcome.
        return toSubmissionResponse(attempt);
    }

    // ============================================================
    // Shared with ProctoringService / ProctoringMonitorService / AttemptExpiryScheduler
    // ============================================================

    public AssessmentAttempt getOwnedAttempt(String attemptId, String candidateId) {
        AssessmentAttempt attempt = attemptRepository.findByAttemptId(attemptId)
                .orElseThrow(() -> new ResourceNotFoundException("Attempt not found: " + attemptId));
        if (!Objects.equals(attempt.getCandidateId(), candidateId)) {
            throw new ResourceNotFoundException("Attempt not found: " + attemptId);
        }
        return attempt;
    }

    /** Lazily finalises an ACTIVE attempt whose deadline has passed, so no request ever operates on
     * an attempt that should already be over — the scheduler is only a backstop for idle attempts. */
    public AssessmentAttempt refreshIfExpired(AssessmentAttempt attempt) {
        if (attempt.getStatus() == AttemptStatus.ACTIVE && attempt.getScheduledDeadline() != null
                && !Instant.now().isBefore(attempt.getScheduledDeadline())) {
            return finalizeAttempt(attempt.getAttemptId(), SubmissionType.TIME_EXPIRED, SYSTEM_ACTOR, null);
        }
        return attempt;
    }

    public void markVerified(String attemptId) {
        Instant now = Instant.now();
        mongoTemplate.updateFirst(Query.query(Criteria.where("attemptId").is(attemptId)),
                new Update().set("verificationCompletedAt", now).set("updatedAt", now), AssessmentAttempt.class);
    }

    /**
     * Ends an ACTIVE attempt exactly once. The first step atomically claims it (ACTIVE -> SUBMITTING);
     * a concurrent submit, deadline sweep, or termination that loses the claim just gets back the
     * attempt as the winner left it — so an attempt can never be scored twice or end up both
     * SUBMITTED and TERMINATED.
     */
    public AssessmentAttempt finalizeAttempt(String attemptId, SubmissionType type, String actorId, String reason) {
        Instant now = Instant.now();
        AssessmentAttempt claimed = mongoTemplate.findAndModify(
                Query.query(Criteria.where("attemptId").is(attemptId).and("status").is(AttemptStatus.ACTIVE)),
                new Update().set("status", AttemptStatus.SUBMITTING).set("updatedAt", now),
                FindAndModifyOptions.options().returnNew(true),
                AssessmentAttempt.class);
        if (claimed == null) {
            return attemptRepository.findByAttemptId(attemptId)
                    .orElseThrow(() -> new ResourceNotFoundException("Attempt not found: " + attemptId));
        }

        boolean terminated = type == SubmissionType.TERMINATED;
        Instant submittedAt = type == SubmissionType.TIME_EXPIRED && claimed.getScheduledDeadline() != null
                ? claimed.getScheduledDeadline() : now;
        Update done = new Update()
                .set("status", terminated ? AttemptStatus.TERMINATED : AttemptStatus.SUBMITTED)
                .set("submittedAt", submittedAt)
                .set("submissionType", type)
                .set("updatedAt", now);

        templateRepository.findByTemplateId(claimed.getTemplateId()).ifPresent(template -> {
            // Code is scored as it stands at the end: an answer never submitted, or changed after its
            // last submission, is judged now. An outage leaves it for manual review, never blocks this.
            Map<String, CodeEvaluation> evaluations = codeExecutionService.finalEvaluations(
                    template, claimed.getAnswers(), claimed.getCodeEvaluations());
            AttemptScoringService.ScoreSummary score = scoringService.score(template, claimed.getAnswers(), evaluations);
            done.set("codeEvaluations", evaluations)
                    .set("autoScore", score.autoScore())
                    .set("autoGradableMarks", score.autoGradableMarks())
                    .set("totalMarks", score.totalMarks())
                    .set("pendingManualReviewCount", score.pendingManualReviewCount());
        });
        if (terminated) {
            done.set("terminationReason", reason).set("terminatedBy", actorId);
        }
        mongoTemplate.updateFirst(Query.query(Criteria.where("attemptId").is(attemptId)), done, AssessmentAttempt.class);

        AssignmentStatus assignmentStatus = switch (type) {
            case CANDIDATE -> AssignmentStatus.SUBMITTED;
            case TIME_EXPIRED -> AssignmentStatus.AUTO_SUBMITTED;
            case TERMINATED -> AssignmentStatus.TERMINATED;
        };
        transitionAssignment(claimed.getAssignmentId(), assignmentStatus, actorId);

        log.info("Attempt {} finalised as {} by {}", attemptId, type, actorId);
        return attemptRepository.findByAttemptId(attemptId).orElse(claimed);
    }

    /**
     * Compare-and-set on the current status, so the pushed history entry's `from` is always the
     * status actually replaced; retried a few times if another writer changes it in between.
     */
    public void transitionAssignment(String assignmentId, AssignmentStatus target, String actorId) {
        for (int i = 0; i < 3; i++) {
            AssessmentAssignment current = assignmentRepository.findByAssignmentId(assignmentId).orElse(null);
            if (current == null || current.getStatus() == target) {
                return;
            }
            Instant now = Instant.now();
            Update update = new Update()
                    .set("status", target)
                    .set("updatedAt", now)
                    .push("statusHistory", AssignmentStatusHistory.builder()
                            .from(current.getStatus()).to(target).changedBy(actorId).changedAt(now).build());
            long modified = mongoTemplate.updateFirst(
                    Query.query(Criteria.where("assignmentId").is(assignmentId).and("status").is(current.getStatus())),
                    update, AssessmentAssignment.class).getModifiedCount();
            if (modified > 0) {
                return;
            }
        }
        log.warn("Could not move assignment {} to {} after repeated concurrent changes", assignmentId, target);
    }

    public static long remainingSeconds(AssessmentAttempt attempt, Instant now) {
        if (attempt.getScheduledDeadline() == null) {
            return 0;
        }
        return Math.max(0, Duration.between(now, attempt.getScheduledDeadline()).getSeconds());
    }

    static Instant computeDeadline(Instant now, Integer durationMinutes, Instant expiryTime) {
        int minutes = durationMinutes != null && durationMinutes > 0 ? durationMinutes : FALLBACK_DURATION_MINUTES;
        Instant deadline = now.plus(Duration.ofMinutes(minutes));
        return expiryTime != null && expiryTime.isBefore(deadline) ? expiryTime : deadline;
    }

    /** Sections keep their authored order; questions are shuffled within a section when the
     * template asks for it — a candidate never sees a coding question interleaved into the MCQ round. */
    static List<String> buildQuestionOrder(AssessmentTemplate template, Random random) {
        List<String> order = new ArrayList<>();
        template.getSections().stream()
                .sorted(Comparator.comparingInt(AssessmentSection::getOrder))
                .forEach(section -> {
                    List<AssessmentQuestion> questions = new ArrayList<>(section.getQuestions());
                    questions.sort(Comparator.comparingInt(AssessmentQuestion::getOrder));
                    if (template.isRandomizeQuestions()) {
                        Collections.shuffle(questions, random);
                    }
                    questions.forEach(q -> order.add(q.getQuestionId()));
                });
        return order;
    }

    // ============================================================
    // Internals
    // ============================================================

    private AttemptWorkspaceResponse buildWorkspace(AssessmentAttempt attempt, AssessmentAssignment assignment) {
        AssessmentTemplate template = getTemplate(attempt.getTemplateId());
        Instant now = Instant.now();
        boolean active = attempt.getStatus() == AttemptStatus.ACTIVE;
        ProctoringSession session = sessionRepository.findById(attempt.getAttemptId()).orElse(null);

        return AttemptWorkspaceResponse.builder()
                .attemptId(attempt.getAttemptId())
                .assignmentId(attempt.getAssignmentId())
                .templateTitle(template.getTitle())
                .instructions(template.getInstructions())
                .status(attempt.getStatus())
                .attemptNumber(attempt.getAttemptNumber())
                .maxAttempts(assignment.getMaxAttempts())
                .durationMinutes(template.getDurationMinutes())
                .consentGiven(attempt.getConsentGivenAt() != null)
                .verificationCompleted(attempt.getVerificationCompletedAt() != null)
                .startedAt(attempt.getStartedAt())
                .scheduledDeadline(attempt.getScheduledDeadline())
                .remainingSeconds(active ? remainingSeconds(attempt, now) : null)
                .serverTime(now)
                // Question content is only released once the timer is running.
                .questions(active ? orderedQuestions(template, attempt) : List.of())
                .answers(active && attempt.getAnswers() != null ? attempt.getAnswers() : Map.of())
                .codeSubmissions(active ? CodeSubmissionService.submissionsForCandidate(attempt) : Map.of())
                .totalQuestions(template.totalQuestionCount())
                .proctoring(AttemptWorkspaceResponse.ProctoringConfig.builder()
                        .frameIntervalSeconds(proctoringProperties.frameIntervalSeconds())
                        .identityVerificationAvailable(session != null && session.isIdentityVerificationAvailable())
                        .build())
                .submittedAt(attempt.getSubmittedAt())
                .submissionType(attempt.getSubmissionType())
                .terminationReason(attempt.getTerminationReason())
                .build();
    }

    private List<AttemptWorkspaceResponse.WorkspaceQuestion> orderedQuestions(AssessmentTemplate template, AssessmentAttempt attempt) {
        Map<String, AssessmentSection> sectionByQuestion = new HashMap<>();
        Map<String, AssessmentQuestion> questionById = new HashMap<>();
        for (AssessmentSection section : template.getSections()) {
            for (AssessmentQuestion question : section.getQuestions()) {
                sectionByQuestion.put(question.getQuestionId(), section);
                questionById.put(question.getQuestionId(), question);
            }
        }

        List<AttemptWorkspaceResponse.WorkspaceQuestion> result = new ArrayList<>();
        for (String questionId : attempt.getQuestionOrder()) {
            AssessmentQuestion question = questionById.get(questionId);
            if (question == null) {
                continue;
            }
            AssessmentQuestionCandidateView view = AssessmentQuestionCandidateView.from(question);
            if (view.getCodingProblem() != null) {
                // The languages the candidate may actually use: the question's, else the assessment's,
                // else all supported, the same rule the run/submit endpoints enforce.
                view.getCodingProblem().setAllowedLanguages(
                        CodeExecutionService.effectiveLanguages(question.getCodingProblem(), template.getAllowedLanguages()));
            }
            if (template.isRandomizeMcqOptions() && view.getOptions() != null && view.getOptions().size() > 1) {
                // Seeded per attempt+question: shuffled, but identical on every refresh.
                List<QuestionOptionCandidateView> options = new ArrayList<>(view.getOptions());
                Collections.shuffle(options, new Random(Objects.hash(attempt.getAttemptId(), questionId)));
                view.setOptions(options);
            }
            AssessmentSection section = sectionByQuestion.get(questionId);
            result.add(AttemptWorkspaceResponse.WorkspaceQuestion.builder()
                    .sectionId(section.getSectionId())
                    .sectionTitle(section.getTitle())
                    .question(view)
                    .build());
        }
        return result;
    }

    private AttemptSubmissionResponse toSubmissionResponse(AssessmentAttempt attempt) {
        AssessmentTemplate template = getTemplate(attempt.getTemplateId());
        AttemptScoringService.ScoreSummary score = scoringService.score(template, attempt.getAnswers(), attempt.getCodeEvaluations());
        return AttemptSubmissionResponse.builder()
                .attemptId(attempt.getAttemptId())
                .status(attempt.getStatus())
                .submissionType(attempt.getSubmissionType())
                .submittedAt(attempt.getSubmittedAt())
                .answeredCount(score.answeredCount())
                .totalQuestions(template.totalQuestionCount())
                .terminationReason(attempt.getTerminationReason())
                .build();
    }

    private void assertCanStartNewAttempt(AssessmentAssignment assignment, Instant now) {
        assertWindowOpen(assignment, now);
        if (assignment.getAttemptsUsed() >= assignment.getMaxAttempts()) {
            throw new AssessmentNotEligibleException("You have already used all " + assignment.getMaxAttempts()
                    + " attempt(s) for this assessment.");
        }
    }

    private void assertWindowOpen(AssessmentAssignment assignment, Instant now) {
        if (CLOSED_ASSIGNMENT_STATUSES.contains(assignment.getStatus())) {
            throw new AssessmentNotEligibleException("This assessment is no longer available (" + assignment.getStatus() + ").");
        }
        if (assignment.getScheduledStart() != null && now.isBefore(assignment.getScheduledStart())) {
            throw new AssessmentNotEligibleException("This assessment opens at " + assignment.getScheduledStart() + ".");
        }
        if (assignment.getExpiryTime() != null && !now.isBefore(assignment.getExpiryTime())) {
            throw new AssessmentNotEligibleException("The window for this assessment closed at " + assignment.getExpiryTime() + ".");
        }
    }

    private AssessmentAssignment getOwnedAssignment(String assignmentId, String candidateId) {
        AssessmentAssignment assignment = getAssignment(assignmentId);
        if (!Objects.equals(assignment.getCandidateId(), candidateId)) {
            throw new ResourceNotFoundException("Assignment not found: " + assignmentId);
        }
        return assignment;
    }

    private AssessmentAssignment getAssignment(String assignmentId) {
        return assignmentRepository.findByAssignmentId(assignmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Assignment not found: " + assignmentId));
    }

    private AssessmentTemplate getTemplate(String templateId) {
        return templateRepository.findByTemplateId(templateId)
                .orElseThrow(() -> new ResourceNotFoundException("Assessment template not found: " + templateId));
    }
}
