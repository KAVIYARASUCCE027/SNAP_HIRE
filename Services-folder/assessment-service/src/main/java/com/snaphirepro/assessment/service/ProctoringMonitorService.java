package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.config.ProctoringProperties;
import com.snaphirepro.assessment.dto.EvidenceResponse;
import com.snaphirepro.assessment.dto.MonitorAttemptDetailResponse;
import com.snaphirepro.assessment.dto.MonitorCandidateResponse;
import com.snaphirepro.assessment.dto.MonitorOverviewResponse;
import com.snaphirepro.assessment.dto.ProctoringEventResponse;
import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.AssessmentQuestion;
import com.snaphirepro.assessment.entity.AssessmentSection;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.CandidateAnswer;
import com.snaphirepro.assessment.entity.CodeEvaluation;
import com.snaphirepro.assessment.entity.ProctoringEvent;
import com.snaphirepro.assessment.entity.ProctoringEventType;
import com.snaphirepro.assessment.entity.ProctoringEvidence;
import com.snaphirepro.assessment.entity.ProctoringSession;
import com.snaphirepro.assessment.exception.InvalidAssessmentStateException;
import com.snaphirepro.assessment.exception.ResourceNotFoundException;
import com.snaphirepro.assessment.repository.AssessmentAssignmentRepository;
import com.snaphirepro.assessment.repository.AssessmentAttemptRepository;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import com.snaphirepro.assessment.repository.ProctoringEventRepository;
import com.snaphirepro.assessment.repository.ProctoringEvidenceRepository;
import com.snaphirepro.assessment.repository.ProctoringSessionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The recruiter's live proctoring monitor. Every method resolves the template behind the requested
 * attempt/evidence and applies the same ownership rule as AssessmentTemplateService: 404 if it does
 * not exist, 403 if it belongs to another recruiter, ADMIN bypasses ownership.
 */
@Service
@RequiredArgsConstructor
public class ProctoringMonitorService {

    private static final int MAX_TIMELINE_EVENTS = 300;
    static final int HIGH_RISK_SCORE = 40;
    static final int MEDIUM_RISK_SCORE = 15;

    private final AssessmentTemplateRepository templateRepository;
    private final AssessmentAssignmentRepository assignmentRepository;
    private final AssessmentAttemptRepository attemptRepository;
    private final ProctoringSessionRepository sessionRepository;
    private final ProctoringEventRepository eventRepository;
    private final ProctoringEvidenceRepository evidenceRepository;
    private final AssessmentAttemptService attemptService;
    private final ProctoringService proctoringService;
    private final ProctoringRecorder recorder;
    private final AttemptScoringService scoringService;
    private final ProctoringProperties properties;

    public MonitorOverviewResponse getOverview(String templateId, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = ownedTemplate(templateId, recruiterId, isAdmin);
        Instant now = Instant.now();

        List<AssessmentAssignment> assignments = assignmentRepository.findByTemplateIdOrderByCreatedAtDesc(templateId);
        Map<String, AssessmentAttempt> latestAttempts = attemptRepository
                .findByAssignmentIdIn(assignments.stream().map(AssessmentAssignment::getAssignmentId).toList())
                .stream()
                .map(attemptService::refreshIfExpired)
                .collect(Collectors.toMap(AssessmentAttempt::getAssignmentId, Function.identity(),
                        (a, b) -> a.getAttemptNumber() >= b.getAttemptNumber() ? a : b));
        Map<String, ProctoringSession> sessions = sessionRepository
                .findByAttemptIdIn(latestAttempts.values().stream().map(AssessmentAttempt::getAttemptId).toList())
                .stream()
                .collect(Collectors.toMap(ProctoringSession::getAttemptId, Function.identity()));

        List<MonitorCandidateResponse> rows = new ArrayList<>();
        for (AssessmentAssignment assignment : assignments) {
            AssessmentAttempt attempt = latestAttempts.get(assignment.getAssignmentId());
            ProctoringSession session = attempt != null ? sessions.get(attempt.getAttemptId()) : null;
            // Assignment counters/status may have moved when refreshIfExpired finalised an attempt.
            AssessmentAssignment current = attempt != null && attempt.getStatus() != AttemptStatus.ACTIVE
                    ? assignmentRepository.findByAssignmentId(assignment.getAssignmentId()).orElse(assignment)
                    : assignment;
            rows.add(toRow(current, attempt, session, template, now));
        }

        return MonitorOverviewResponse.builder()
                .templateId(template.getTemplateId())
                .title(template.getTitle())
                .templateStatus(template.getStatus())
                .durationMinutes(template.getDurationMinutes())
                .totalQuestions(template.totalQuestionCount())
                .totalMarks(template.totalMarks())
                .frameIntervalSeconds(properties.frameIntervalSeconds())
                .serverTime(now)
                .summary(summarize(rows))
                .candidates(rows)
                .build();
    }

    public MonitorAttemptDetailResponse getAttemptDetail(String attemptId, String recruiterId, boolean isAdmin) {
        AssessmentAttempt attempt = attemptService.refreshIfExpired(attempt(attemptId));
        AssessmentTemplate template = ownedTemplate(attempt.getTemplateId(), recruiterId, isAdmin);
        AssessmentAssignment assignment = assignmentRepository.findByAssignmentId(attempt.getAssignmentId())
                .orElseThrow(() -> new ResourceNotFoundException("Assignment not found: " + attempt.getAssignmentId()));
        ProctoringSession session = sessionRepository.findById(attemptId).orElse(null);

        List<ProctoringEventResponse> events = eventRepository
                .findByAttemptIdOrderByOccurredAtDesc(attemptId, PageRequest.of(0, MAX_TIMELINE_EVENTS))
                .stream().map(ProctoringEventResponse::from).toList();

        return MonitorAttemptDetailResponse.builder()
                .templateId(template.getTemplateId())
                .templateTitle(template.getTitle())
                .totalMarks(template.totalMarks())
                .candidate(toRow(assignment, attempt, session, template, Instant.now()))
                .referenceEvidenceId(session != null ? session.getReferenceEvidenceId() : null)
                .events(events)
                .questionReviews(questionReviews(template, attempt))
                .build();
    }

    public EvidenceResponse getLatestSnapshot(String attemptId, String recruiterId, boolean isAdmin) {
        return getEvidence(ProctoringEvidence.latestIdFor(attemptId), recruiterId, isAdmin);
    }

    public EvidenceResponse getEvidence(String evidenceId, String recruiterId, boolean isAdmin) {
        ProctoringEvidence evidence = evidenceRepository.findById(evidenceId)
                .orElseThrow(() -> new ResourceNotFoundException("Evidence not found: " + evidenceId));
        ownedTemplate(evidence.getTemplateId(), recruiterId, isAdmin);
        return EvidenceResponse.from(evidence);
    }

    public ProctoringEventResponse sendWarning(String attemptId, String message, String recruiterId, boolean isAdmin) {
        AssessmentAttempt attempt = attemptService.refreshIfExpired(attempt(attemptId));
        ownedTemplate(attempt.getTemplateId(), recruiterId, isAdmin);
        if (attempt.getStatus() != AttemptStatus.ACTIVE) {
            throw new InvalidAssessmentStateException("Warnings can only be sent while the candidate is taking the assessment.");
        }

        String text = message.trim();
        recorder.queueWarning(attemptId, ProctoringSession.RecruiterWarning.builder()
                .message(text).sentBy(recruiterId).sentAt(Instant.now()).build());
        ProctoringEvent event = recorder.recordEvent(attempt, ProctoringEventType.RECRUITER_WARNING,
                ProctoringEventType.RECRUITER_WARNING.getDefaultSeverity(), "Warning sent: " + text, null, recruiterId);
        return ProctoringEventResponse.from(event);
    }

    public MonitorCandidateResponse terminate(String attemptId, String reason, String recruiterId, boolean isAdmin) {
        AssessmentAttempt attempt = attemptService.refreshIfExpired(attempt(attemptId));
        AssessmentTemplate template = ownedTemplate(attempt.getTemplateId(), recruiterId, isAdmin);
        if (attempt.getStatus() != AttemptStatus.ACTIVE) {
            throw new InvalidAssessmentStateException("Only an assessment in progress can be terminated (this attempt is " + attempt.getStatus() + ").");
        }

        AssessmentAttempt ended = proctoringService.terminate(attempt, recruiterId, "Terminated by recruiter: " + reason.trim());
        AssessmentAssignment assignment = assignmentRepository.findByAssignmentId(ended.getAssignmentId()).orElseThrow();
        return toRow(assignment, ended, sessionRepository.findById(attemptId).orElse(null), template, Instant.now());
    }

    // ------------------------------------------------------------

    MonitorCandidateResponse toRow(AssessmentAssignment assignment, AssessmentAttempt attempt, ProctoringSession session,
                                   AssessmentTemplate template, Instant now) {
        MonitorCandidateResponse.MonitorCandidateResponseBuilder row = MonitorCandidateResponse.builder()
                .assignmentId(assignment.getAssignmentId())
                .applicationId(assignment.getApplicationId())
                .candidateId(assignment.getCandidateId())
                .candidateName(assignment.getCandidateName())
                .candidateEmail(assignment.getCandidateEmail())
                .assignmentStatus(assignment.getStatus())
                .scheduledStart(assignment.getScheduledStart())
                .expiryTime(assignment.getExpiryTime())
                .attemptsUsed(assignment.getAttemptsUsed())
                .maxAttempts(assignment.getMaxAttempts());

        if (attempt == null) {
            return row.build();
        }

        boolean active = attempt.getStatus() == AttemptStatus.ACTIVE;
        row.attempt(MonitorCandidateResponse.AttemptSummary.builder()
                .attemptId(attempt.getAttemptId())
                .attemptNumber(attempt.getAttemptNumber())
                .status(attempt.getStatus())
                .startedAt(attempt.getStartedAt())
                .scheduledDeadline(attempt.getScheduledDeadline())
                .submittedAt(attempt.getSubmittedAt())
                .submissionType(attempt.getSubmissionType())
                .remainingSeconds(active ? AssessmentAttemptService.remainingSeconds(attempt, now) : null)
                .answeredCount(scoringService.score(template, attempt.getAnswers()).answeredCount())
                .totalQuestions(template.totalQuestionCount())
                .autoScore(attempt.getAutoScore())
                .autoGradableMarks(attempt.getAutoGradableMarks())
                .pendingManualReviewCount(attempt.getPendingManualReviewCount())
                .terminationReason(attempt.getTerminationReason())
                .build());

        int riskScore = session != null ? Math.min(100, session.getRiskPoints()) : 0;
        MonitorCandidateResponse.FeedStatus feed;
        if (!active) {
            feed = MonitorCandidateResponse.FeedStatus.OFFLINE;
        } else if (session != null && session.getLastFrameAt() != null
                && session.getLastFrameAt().isAfter(now.minusSeconds(properties.staleFeedSeconds()))) {
            feed = MonitorCandidateResponse.FeedStatus.LIVE;
        } else {
            feed = MonitorCandidateResponse.FeedStatus.STALE;
        }

        row.proctoring(MonitorCandidateResponse.ProctoringSummary.builder()
                .verificationCompleted(attempt.getVerificationCompletedAt() != null)
                .identityVerificationAvailable(session != null && session.isIdentityVerificationAvailable())
                .feedStatus(feed)
                .lastFrameAt(session != null ? session.getLastFrameAt() : null)
                .framesAnalyzed(session != null ? session.getFramesAnalyzed() : 0)
                .violationCount(session != null ? session.getViolationCount() : 0)
                .riskScore(riskScore)
                .riskLevel(riskLevel(riskScore))
                .violationCounts(session != null && session.getViolationCounts() != null ? session.getViolationCounts() : Map.of())
                .lastAnalysis(session != null ? session.getLastAnalysis() : null)
                .build());
        return row.build();
    }

    static MonitorCandidateResponse.RiskLevel riskLevel(int riskScore) {
        if (riskScore >= HIGH_RISK_SCORE) {
            return MonitorCandidateResponse.RiskLevel.HIGH;
        }
        return riskScore >= MEDIUM_RISK_SCORE ? MonitorCandidateResponse.RiskLevel.MEDIUM : MonitorCandidateResponse.RiskLevel.LOW;
    }

    private static MonitorOverviewResponse.Summary summarize(List<MonitorCandidateResponse> rows) {
        int notStarted = 0, verifying = 0, live = 0, completed = 0, terminated = 0, flagged = 0;
        for (MonitorCandidateResponse row : rows) {
            if (row.getAttempt() == null) {
                notStarted++;
            } else {
                switch (row.getAttempt().getStatus()) {
                    case NOT_STARTED -> verifying++;
                    case ACTIVE, SUBMITTING -> live++;
                    case SUBMITTED, EVALUATING, EVALUATED -> completed++;
                    case TERMINATED -> terminated++;
                }
            }
            if (row.getProctoring() != null && row.getProctoring().getRiskLevel() == MonitorCandidateResponse.RiskLevel.HIGH) {
                flagged++;
            }
        }
        return MonitorOverviewResponse.Summary.builder()
                .assigned(rows.size()).notStarted(notStarted).verifying(verifying).live(live)
                .completed(completed).terminated(terminated).flagged(flagged)
                .build();
    }

    private List<MonitorAttemptDetailResponse.QuestionReview> questionReviews(AssessmentTemplate template, AssessmentAttempt attempt) {
        Map<String, CandidateAnswer> answers = attempt.getAnswers() != null ? attempt.getAnswers() : new HashMap<>();
        List<MonitorAttemptDetailResponse.QuestionReview> reviews = new ArrayList<>();
        template.getSections().stream().sorted(Comparator.comparingInt(AssessmentSection::getOrder)).forEach(section ->
                section.getQuestions().stream().sorted(Comparator.comparingInt(AssessmentQuestion::getOrder)).forEach(question -> {
                    CandidateAnswer answer = answers.get(question.getQuestionId());
                    CodeEvaluation codeEvaluation = attempt.getCodeEvaluations() != null
                            ? attempt.getCodeEvaluations().get(question.getQuestionId()) : null;
                    AttemptScoringService.QuestionResult result = scoringService.evaluate(question, answer, codeEvaluation);
                    reviews.add(MonitorAttemptDetailResponse.QuestionReview.builder()
                            .questionId(question.getQuestionId())
                            .sectionTitle(section.getTitle())
                            .title(question.getTitle())
                            .description(question.getDescription())
                            .type(question.getType())
                            .marks(question.getMarks())
                            .outcome(result.outcome())
                            .awardedMarks(result.awardedMarks())
                            .answer(answer)
                            .codeEvaluation(codeEvaluation)
                            .options(question.getOptions())
                            .gradingGuidance(question.getGradingGuidance())
                            .build());
                }));
        return reviews;
    }

    private AssessmentAttempt attempt(String attemptId) {
        return attemptRepository.findByAttemptId(attemptId)
                .orElseThrow(() -> new ResourceNotFoundException("Attempt not found: " + attemptId));
    }

    private AssessmentTemplate ownedTemplate(String templateId, String recruiterId, boolean isAdmin) {
        AssessmentTemplate template = templateRepository.findByTemplateId(templateId)
                .orElseThrow(() -> new ResourceNotFoundException("Assessment template not found: " + templateId));
        if (!isAdmin && !template.getRecruiterId().equals(recruiterId)) {
            throw new AccessDeniedException("You do not have permission to monitor this assessment");
        }
        return template;
    }
}
