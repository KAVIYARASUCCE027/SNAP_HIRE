package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.client.ProctoringAnalysisClient;
import com.snaphirepro.assessment.client.dto.FrameAnalysisResult;
import com.snaphirepro.assessment.client.dto.ReferenceAnalysisResult;
import com.snaphirepro.assessment.config.ProctoringProperties;
import com.snaphirepro.assessment.dto.BrowserEventRequest;
import com.snaphirepro.assessment.dto.ProctoringFeedbackResponse;
import com.snaphirepro.assessment.dto.ReferenceVerificationResponse;
import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.ProctoringEventSource;
import com.snaphirepro.assessment.entity.ProctoringEventType;
import com.snaphirepro.assessment.entity.ProctoringSession;
import com.snaphirepro.assessment.entity.ProctoringSeverity;
import com.snaphirepro.assessment.entity.SubmissionType;
import com.snaphirepro.assessment.exception.InvalidAssessmentStateException;
import com.snaphirepro.assessment.exception.ProctoringUnavailableException;
import com.snaphirepro.assessment.repository.ProctoringSessionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;

/**
 * Web-exam integration of the AI-Proctoring-System. The standalone app read a local webcam in a
 * loop; here the candidate's exam page uploads a still every few seconds, this service checks the
 * attempt is theirs and still running, and proctoring-service runs the same detection pipeline
 * (YOLOv8 person/phone, MediaPipe gaze, face_recognition identity) on it.
 *
 * What was the desktop app's `cheating/` screenshot folder becomes ProctoringEvidence linked to a
 * timeline ProctoringEvent the recruiter reviews live; its "exit after 3 unknown faces" becomes
 * automatic termination after `proctoring.face-mismatch-terminate-threshold` consecutive
 * mismatching frames.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProctoringService {

    public static final String SYSTEM_PROCTORING_ACTOR = "system:proctoring";
    private static final List<String> ACCEPTED_IMAGE_PREFIXES = List.of(
            "data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,");

    private final AssessmentAttemptService attemptService;
    private final ProctoringAnalysisClient analysisClient;
    private final ProctoringRecorder recorder;
    private final ProctoringSessionRepository sessionRepository;
    private final ProctoringProperties properties;

    public ReferenceVerificationResponse registerReference(String attemptId, String candidateId, String image) {
        AssessmentAttempt attempt = attemptService.getOwnedAttempt(attemptId, candidateId);
        if (attempt.getStatus() != AttemptStatus.NOT_STARTED) {
            throw new InvalidAssessmentStateException("Identity verification can only be completed before the assessment starts.");
        }
        ProctoringRecorder.CapturedImage captured = decode(image);

        ReferenceAnalysisResult result;
        try {
            result = analysisClient.analyzeReference(image);
        } catch (ProctoringUnavailableException e) {
            if (!properties.allowWithoutAnalysis()) {
                throw e;
            }
            // Local development without proctoring-service: keep the photo, skip the face checks.
            log.warn("Attempt {} verified WITHOUT face analysis (proctoring.allow-without-analysis): {}", attemptId, e.getMessage());
            recorder.ensureSession(attempt);
            recorder.saveReference(attempt, captured, null, false);
            attemptService.markVerified(attemptId);
            return ReferenceVerificationResponse.builder().accepted(true).identityVerificationAvailable(false).build();
        }
        if (!result.isAccepted()) {
            return ReferenceVerificationResponse.builder()
                    .accepted(false)
                    .reason(result.getReason())
                    .identityVerificationAvailable(result.isIdentityVerificationAvailable())
                    .build();
        }

        boolean identityAvailable = result.isIdentityVerificationAvailable() && result.getEncoding() != null;
        recorder.ensureSession(attempt);
        recorder.saveReference(attempt, captured, result.getEncoding(), identityAvailable);
        attemptService.markVerified(attemptId);
        if (!identityAvailable) {
            log.warn("Attempt {} verified without face recognition — identity checks will be skipped", attemptId);
        }

        return ReferenceVerificationResponse.builder().accepted(true).identityVerificationAvailable(identityAvailable).build();
    }

    public ProctoringFeedbackResponse analyzeFrame(String attemptId, String candidateId, String image) {
        AssessmentAttempt attempt = attemptService.refreshIfExpired(attemptService.getOwnedAttempt(attemptId, candidateId));
        if (attempt.getStatus() != AttemptStatus.ACTIVE) {
            return feedback(attempt, List.of(), List.of());
        }
        ProctoringRecorder.CapturedImage captured = decode(image);

        ProctoringSession session = sessionRepository.findById(attemptId).orElse(null);
        List<Double> reference = session != null ? session.getReferenceEncoding() : null;
        FrameAnalysisResult result;
        try {
            result = analysisClient.analyzeFrame(image, reference);
        } catch (ProctoringUnavailableException e) {
            if (!properties.allowWithoutAnalysis()) {
                throw e;
            }
            // Local development without proctoring-service: nothing is analysed, but the monitor's
            // feed stays live and recruiter warnings still reach the candidate, as on the normal path.
            Instant receivedAt = Instant.now();
            recorder.saveLatestFrame(attempt, captured, receivedAt);
            recorder.recordFrameReceived(attemptId, receivedAt);
            return feedback(attempt, List.of(), drainWarnings(attemptId));
        }

        Instant now = Instant.now();
        recorder.saveLatestFrame(attempt, captured, now);

        List<ProctoringFeedbackResponse.ViolationNotice> notices = new ArrayList<>();
        List<ProctoringEventType> detectedTypes = new ArrayList<>();
        String evidenceId = null;
        Duration cooldown = Duration.ofSeconds(properties.eventCooldownSeconds());

        for (FrameAnalysisResult.Violation violation : result.getViolations()) {
            ProctoringEventType type = parseType(violation.getType());
            if (type == null || type.getSource() != ProctoringEventSource.AI) {
                log.warn("Ignoring unknown violation type '{}' from proctoring-service", violation.getType());
                continue;
            }
            ProctoringSeverity severity = parseSeverity(violation.getSeverity(), type.getDefaultSeverity());
            String message = StringUtils.hasText(violation.getMessage()) ? violation.getMessage() : type.getDefaultMessage();
            detectedTypes.add(type);
            notices.add(ProctoringFeedbackResponse.ViolationNotice.builder().type(type).severity(severity).message(message).build());

            if (recorder.claimCooldown(attemptId, type, cooldown, now)) {
                if (evidenceId == null) {
                    evidenceId = recorder.saveViolationEvidence(attempt, captured, now);
                }
                recorder.recordEvent(attempt, type, severity, message, evidenceId, null);
            }
        }

        boolean mismatch = detectedTypes.contains(ProctoringEventType.FACE_MISMATCH);
        int mismatchStreak = recorder.recordFrameAnalysis(attemptId, toAnalysis(result, detectedTypes, now),
                mismatch, Boolean.TRUE.equals(result.getIdentityMatched()));

        int threshold = properties.faceMismatchTerminateThreshold();
        if (threshold > 0 && mismatch && mismatchStreak >= threshold) {
            attempt = terminate(attempt, SYSTEM_PROCTORING_ACTOR,
                    "Automatically terminated: the person in front of the camera did not match the verified candidate in "
                            + mismatchStreak + " consecutive checks.");
        }

        return feedback(attempt, notices, drainWarnings(attemptId));
    }

    public ProctoringFeedbackResponse recordBrowserEvent(String attemptId, String candidateId, BrowserEventRequest request) {
        if (!ProctoringEventType.BROWSER_REPORTABLE.contains(request.getType())) {
            throw new IllegalArgumentException("Event type " + request.getType() + " cannot be reported by the exam page");
        }
        AssessmentAttempt attempt = attemptService.refreshIfExpired(attemptService.getOwnedAttempt(attemptId, candidateId));
        if (attempt.getStatus() != AttemptStatus.ACTIVE) {
            return feedback(attempt, List.of(), List.of());
        }

        ProctoringEventType type = request.getType();
        Instant now = Instant.now();
        if (recorder.claimCooldown(attemptId, type, Duration.ofSeconds(properties.browserEventCooldownSeconds()), now)) {
            String message = StringUtils.hasText(request.getDetail())
                    ? type.getDefaultMessage() + " (" + request.getDetail().trim() + ")"
                    : type.getDefaultMessage();
            recorder.recordEvent(attempt, type, type.getDefaultSeverity(), message, null, null);
        }
        return feedback(attempt, List.of(), drainWarnings(attemptId));
    }

    /** Used by automatic termination above and by the recruiter from the live monitor. */
    public AssessmentAttempt terminate(AssessmentAttempt attempt, String actorId, String reason) {
        AssessmentAttempt ended = attemptService.finalizeAttempt(attempt.getAttemptId(), SubmissionType.TERMINATED, actorId, reason);
        if (ended.getStatus() == AttemptStatus.TERMINATED && actorId.equals(ended.getTerminatedBy())) {
            recorder.recordEvent(ended, ProctoringEventType.ATTEMPT_TERMINATED, ProctoringSeverity.HIGH, reason, null,
                    actorId.startsWith("system:") ? null : actorId);
            log.warn("Attempt {} terminated by {}: {}", attempt.getAttemptId(), actorId, reason);
        }
        return ended;
    }

    // ------------------------------------------------------------

    private ProctoringFeedbackResponse feedback(AssessmentAttempt attempt, List<ProctoringFeedbackResponse.ViolationNotice> notices,
                                                List<String> warnings) {
        boolean active = attempt.getStatus() == AttemptStatus.ACTIVE;
        return ProctoringFeedbackResponse.builder()
                .attemptStatus(attempt.getStatus())
                .remainingSeconds(active ? AssessmentAttemptService.remainingSeconds(attempt, Instant.now()) : null)
                .terminated(attempt.getStatus() == AttemptStatus.TERMINATED)
                .terminationReason(attempt.getTerminationReason())
                .violations(notices)
                .recruiterWarnings(warnings)
                .build();
    }

    private List<String> drainWarnings(String attemptId) {
        return recorder.drainWarnings(attemptId).stream().map(ProctoringSession.RecruiterWarning::getMessage).toList();
    }

    private ProctoringRecorder.CapturedImage decode(String image) {
        if (image.length() > properties.maxImageBytes()) {
            throw new IllegalArgumentException("The webcam image is too large.");
        }
        String prefix = ACCEPTED_IMAGE_PREFIXES.stream().filter(image::startsWith).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("The webcam image must be a JPEG, PNG or WebP data URL."));
        try {
            byte[] bytes = Base64.getDecoder().decode(image.substring(prefix.length()));
            return new ProctoringRecorder.CapturedImage(bytes, prefix.substring(5, prefix.indexOf(';')));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("The webcam image is not valid base64.");
        }
    }

    private static ProctoringSession.FrameAnalysis toAnalysis(FrameAnalysisResult result, List<ProctoringEventType> types, Instant now) {
        return ProctoringSession.FrameAnalysis.builder()
                .faceCount(result.getFaceCount())
                .personCount(result.getPersonCount())
                .phoneDetected(result.getPhoneDetected())
                .gaze(result.getGaze())
                .identityChecked(result.isIdentityChecked())
                .identityMatched(result.getIdentityMatched())
                .violationTypes(types.stream().map(Enum::name).toList())
                .processingMs(result.getProcessingMs())
                .analyzedAt(now)
                .build();
    }

    private static ProctoringEventType parseType(String value) {
        try {
            return value == null ? null : ProctoringEventType.valueOf(value);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static ProctoringSeverity parseSeverity(String value, ProctoringSeverity fallback) {
        try {
            return value == null ? fallback : ProctoringSeverity.valueOf(value);
        } catch (IllegalArgumentException e) {
            return fallback;
        }
    }
}
