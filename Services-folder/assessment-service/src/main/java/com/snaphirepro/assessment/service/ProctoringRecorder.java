package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.ProctoringEvent;
import com.snaphirepro.assessment.entity.ProctoringEventSource;
import com.snaphirepro.assessment.entity.ProctoringEventType;
import com.snaphirepro.assessment.entity.ProctoringEvidence;
import com.snaphirepro.assessment.entity.ProctoringSession;
import com.snaphirepro.assessment.entity.ProctoringSeverity;
import com.snaphirepro.assessment.messaging.ProctoringEventPublisher;
import com.snaphirepro.assessment.repository.ProctoringEventRepository;
import com.snaphirepro.assessment.repository.ProctoringEvidenceRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The only writer of proctoring state. A session is updated concurrently by frame analysis,
 * browser events and the recruiter's monitor, so every change here is a single atomic MongoDB
 * update ($set / $inc / $push, or a conditional findAndModify) — never read-modify-save, which
 * would silently drop counter increments when two requests for the same attempt overlap.
 */
@Component
@RequiredArgsConstructor
public class ProctoringRecorder {

    private final MongoTemplate mongoTemplate;
    private final ProctoringEventRepository eventRepository;
    private final ProctoringEvidenceRepository evidenceRepository;
    private final ProctoringEventPublisher eventPublisher;

    public record CapturedImage(byte[] bytes, String contentType) {
    }

    public void ensureSession(AssessmentAttempt attempt) {
        Update update = new Update()
                .setOnInsert("templateId", attempt.getTemplateId())
                .setOnInsert("assignmentId", attempt.getAssignmentId())
                .setOnInsert("candidateId", attempt.getCandidateId())
                .setOnInsert("identityVerificationAvailable", false)
                .setOnInsert("framesAnalyzed", 0L)
                .setOnInsert("consecutiveFaceMismatches", 0)
                .setOnInsert("violationCount", 0)
                .setOnInsert("riskPoints", 0)
                .setOnInsert("createdAt", Instant.now());
        mongoTemplate.upsert(bySession(attempt.getAttemptId()), update, ProctoringSession.class);
    }

    public void saveReference(AssessmentAttempt attempt, CapturedImage image, List<Double> encoding, boolean identityAvailable) {
        String evidenceId = UUID.randomUUID().toString();
        evidenceRepository.save(evidence(evidenceId, attempt, ProctoringEvidence.Kind.REFERENCE, image, Instant.now()));

        Update update = new Update()
                .set("referenceEncoding", encoding)
                .set("referenceEvidenceId", evidenceId)
                .set("identityVerificationAvailable", identityAvailable)
                .set("consecutiveFaceMismatches", 0);
        mongoTemplate.updateFirst(bySession(attempt.getAttemptId()), update, ProctoringSession.class);
    }

    /** Overwrites the attempt's single LATEST image — the monitor's "live" view. */
    public void saveLatestFrame(AssessmentAttempt attempt, CapturedImage image, Instant capturedAt) {
        evidenceRepository.save(evidence(ProctoringEvidence.latestIdFor(attempt.getAttemptId()), attempt,
                ProctoringEvidence.Kind.LATEST, image, capturedAt));
    }

    public String saveViolationEvidence(AssessmentAttempt attempt, CapturedImage image, Instant capturedAt) {
        String evidenceId = UUID.randomUUID().toString();
        evidenceRepository.save(evidence(evidenceId, attempt, ProctoringEvidence.Kind.VIOLATION, image, capturedAt));
        return evidenceId;
    }

    /**
     * Stores the latest analysis and maintains the consecutive face-mismatch streak: incremented by
     * a mismatch, reset only by a positive match (a frame with no recognisable face neither extends
     * nor breaks the streak — exactly how the original system's unknown_count behaved).
     *
     * @return the streak after this frame
     */
    public int recordFrameAnalysis(String attemptId, ProctoringSession.FrameAnalysis analysis, boolean faceMismatch, boolean faceMatched) {
        Update update = new Update()
                .set("lastFrameAt", analysis.getAnalyzedAt())
                .set("lastAnalysis", analysis)
                .inc("framesAnalyzed", 1);
        if (faceMismatch) {
            update.inc("consecutiveFaceMismatches", 1);
        } else if (faceMatched) {
            update.set("consecutiveFaceMismatches", 0);
        }
        ProctoringSession updated = mongoTemplate.findAndModify(bySession(attemptId), update,
                FindAndModifyOptions.options().returnNew(true), ProctoringSession.class);
        return updated != null ? updated.getConsecutiveFaceMismatches() : 0;
    }

    /**
     * A frame arrived but was not analysed (proctoring.allow-without-analysis while proctoring-service
     * is down): the monitor's feed stays live, and no analysis or face-match streak is touched.
     */
    public void recordFrameReceived(String attemptId, Instant receivedAt) {
        mongoTemplate.updateFirst(bySession(attemptId), new Update().set("lastFrameAt", receivedAt), ProctoringSession.class);
    }

    /**
     * Atomically claims the right to record `type` now: succeeds only if nothing of that type was
     * recorded within `cooldown`. Two overlapping frames that both see a phone produce one event.
     */
    public boolean claimCooldown(String attemptId, ProctoringEventType type, Duration cooldown, Instant now) {
        String field = "lastEventAt." + type.name();
        Query query = Query.query(Criteria.where("attemptId").is(attemptId)
                .orOperator(Criteria.where(field).exists(false), Criteria.where(field).lte(now.minus(cooldown))));
        return mongoTemplate.updateFirst(query, new Update().set(field, now), ProctoringSession.class).getModifiedCount() > 0;
    }

    /**
     * @param actorId the recruiter (or admin) who caused the event, or null for the candidate's
     *                browser, the AI and automatic termination. A termination with an actor is shown
     *                on the timeline as the recruiter's, not the system's.
     */
    public ProctoringEvent recordEvent(AssessmentAttempt attempt, ProctoringEventType type, ProctoringSeverity severity,
                                       String message, String evidenceId, String actorId) {
        ProctoringEventSource source = actorId != null && type.getSource() == ProctoringEventSource.SYSTEM
                ? ProctoringEventSource.RECRUITER
                : type.getSource();
        ProctoringEvent event = ProctoringEvent.builder()
                .eventId(UUID.randomUUID().toString())
                .attemptId(attempt.getAttemptId())
                .assignmentId(attempt.getAssignmentId())
                .templateId(attempt.getTemplateId())
                .candidateId(attempt.getCandidateId())
                .type(type)
                .severity(severity)
                .source(source)
                .message(message)
                .evidenceId(evidenceId)
                .actorId(actorId)
                .occurredAt(Instant.now())
                .build();
        eventRepository.save(event);
        eventPublisher.publish(event);

        if (type.isViolation()) {
            Update counters = new Update()
                    .inc("violationCount", 1)
                    .inc("violationCounts." + type.name(), 1)
                    .inc("riskPoints", severity.getRiskWeight());
            mongoTemplate.updateFirst(bySession(attempt.getAttemptId()), counters, ProctoringSession.class);
        }
        return event;
    }

    public void queueWarning(String attemptId, ProctoringSession.RecruiterWarning warning) {
        mongoTemplate.updateFirst(bySession(attemptId), new Update().push("pendingWarnings", warning), ProctoringSession.class);
    }

    /** Hands queued recruiter warnings to the candidate exactly once (atomic read-and-clear). */
    public List<ProctoringSession.RecruiterWarning> drainWarnings(String attemptId) {
        Query query = Query.query(Criteria.where("attemptId").is(attemptId).and("pendingWarnings.0").exists(true));
        ProctoringSession before = mongoTemplate.findAndModify(query, new Update().set("pendingWarnings", List.of()),
                FindAndModifyOptions.options().returnNew(false), ProctoringSession.class);
        return before != null && before.getPendingWarnings() != null ? before.getPendingWarnings() : List.of();
    }

    private static Query bySession(String attemptId) {
        return Query.query(Criteria.where("attemptId").is(attemptId));
    }

    private static ProctoringEvidence evidence(String evidenceId, AssessmentAttempt attempt, ProctoringEvidence.Kind kind,
                                               CapturedImage image, Instant capturedAt) {
        return ProctoringEvidence.builder()
                .evidenceId(evidenceId)
                .attemptId(attempt.getAttemptId())
                .templateId(attempt.getTemplateId())
                .candidateId(attempt.getCandidateId())
                .kind(kind)
                .contentType(image.contentType())
                .data(image.bytes())
                .capturedAt(capturedAt)
                .build();
    }
}
