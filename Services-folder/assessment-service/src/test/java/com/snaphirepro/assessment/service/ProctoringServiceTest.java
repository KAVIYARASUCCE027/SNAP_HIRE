package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.client.ProctoringAnalysisClient;
import com.snaphirepro.assessment.client.dto.FrameAnalysisResult;
import com.snaphirepro.assessment.config.ProctoringProperties;
import com.snaphirepro.assessment.dto.BrowserEventRequest;
import com.snaphirepro.assessment.dto.ProctoringFeedbackResponse;
import com.snaphirepro.assessment.dto.ReferenceVerificationResponse;
import com.snaphirepro.assessment.exception.ProctoringUnavailableException;
import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.ProctoringEventType;
import com.snaphirepro.assessment.entity.ProctoringSession;
import com.snaphirepro.assessment.entity.ProctoringSeverity;
import com.snaphirepro.assessment.entity.SubmissionType;
import com.snaphirepro.assessment.exception.InvalidAssessmentStateException;
import com.snaphirepro.assessment.repository.ProctoringSessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ProctoringServiceTest {

    private static final String JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

    @Mock private AssessmentAttemptService attemptService;
    @Mock private ProctoringAnalysisClient analysisClient;
    @Mock private ProctoringRecorder recorder;
    @Mock private ProctoringSessionRepository sessionRepository;

    private ProctoringService service;
    private AssessmentAttempt active;

    @BeforeEach
    void setUp() {
        // face-mismatch-terminate-threshold = 3, like the original system's unknown_count >= 3
        ProctoringProperties properties = new ProctoringProperties("http://localhost:8094", 1000, 1000, 5, 10, 2, 3, 20, 1_000_000, false);
        service = new ProctoringService(attemptService, analysisClient, recorder, sessionRepository, properties);

        active = AssessmentAttempt.builder().attemptId("att-1").assignmentId("as-1").templateId("t-1").candidateId("cand-1")
                .status(AttemptStatus.ACTIVE).scheduledDeadline(Instant.now().plusSeconds(600)).build();
    }

    private void givenActiveAttemptAndAnalysis(FrameAnalysisResult result) {
        when(attemptService.getOwnedAttempt("att-1", "cand-1")).thenReturn(active);
        when(attemptService.refreshIfExpired(active)).thenReturn(active);
        when(sessionRepository.findById("att-1"))
                .thenReturn(Optional.of(ProctoringSession.builder().attemptId("att-1").referenceEncoding(List.of(0.1, 0.2)).build()));
        when(analysisClient.analyzeFrame(eq(JPEG), eq(List.of(0.1, 0.2)))).thenReturn(result);
    }

    private static FrameAnalysisResult detected(String type, String severity, Boolean identityMatched) {
        FrameAnalysisResult result = new FrameAnalysisResult();
        result.setFaceCount(1);
        result.setIdentityChecked(identityMatched != null);
        result.setIdentityMatched(identityMatched);
        FrameAnalysisResult.Violation violation = new FrameAnalysisResult.Violation();
        violation.setType(type);
        violation.setSeverity(severity);
        violation.setMessage("detected " + type);
        result.setViolations(List.of(violation));
        return result;
    }

    @Test
    void thirdConsecutiveImpostorFrameTerminatesTheAttempt() {
        givenActiveAttemptAndAnalysis(detected("FACE_MISMATCH", "HIGH", false));
        when(recorder.claimCooldown(eq("att-1"), eq(ProctoringEventType.FACE_MISMATCH), any(), any())).thenReturn(true);
        when(recorder.saveViolationEvidence(eq(active), any(), any())).thenReturn("ev-1");
        when(recorder.recordFrameAnalysis(eq("att-1"), any(), eq(true), eq(false))).thenReturn(3);
        AssessmentAttempt terminated = AssessmentAttempt.builder().attemptId("att-1").status(AttemptStatus.TERMINATED)
                .terminatedBy(ProctoringService.SYSTEM_PROCTORING_ACTOR).terminationReason("impostor").build();
        when(attemptService.finalizeAttempt(eq("att-1"), eq(SubmissionType.TERMINATED), eq(ProctoringService.SYSTEM_PROCTORING_ACTOR), anyString()))
                .thenReturn(terminated);

        ProctoringFeedbackResponse feedback = service.analyzeFrame("att-1", "cand-1", JPEG);

        assertTrue(feedback.isTerminated());
        assertEquals(AttemptStatus.TERMINATED, feedback.getAttemptStatus());
        verify(recorder).recordEvent(eq(active), eq(ProctoringEventType.FACE_MISMATCH), eq(ProctoringSeverity.HIGH), anyString(), eq("ev-1"), isNull());
        verify(recorder).recordEvent(eq(terminated), eq(ProctoringEventType.ATTEMPT_TERMINATED), eq(ProctoringSeverity.HIGH), anyString(), isNull(), isNull());
    }

    @Test
    void mismatchBelowTheThresholdIsFlaggedButTheExamContinues() {
        givenActiveAttemptAndAnalysis(detected("FACE_MISMATCH", "HIGH", false));
        when(recorder.claimCooldown(any(), any(), any(), any())).thenReturn(true);
        when(recorder.recordFrameAnalysis(eq("att-1"), any(), eq(true), eq(false))).thenReturn(2);
        when(recorder.drainWarnings("att-1")).thenReturn(List.of());

        ProctoringFeedbackResponse feedback = service.analyzeFrame("att-1", "cand-1", JPEG);

        assertFalse(feedback.isTerminated());
        assertEquals(List.of(ProctoringEventType.FACE_MISMATCH), feedback.getViolations().stream().map(ProctoringFeedbackResponse.ViolationNotice::getType).toList());
        verify(attemptService, never()).finalizeAttempt(any(), any(), any(), any());
    }

    @Test
    void repeatedDetectionWithinCooldownIsShownToTheCandidateButNotRecordedAgain() {
        givenActiveAttemptAndAnalysis(detected("PHONE_DETECTED", "HIGH", true));
        when(recorder.claimCooldown(eq("att-1"), eq(ProctoringEventType.PHONE_DETECTED), any(), any())).thenReturn(false);
        when(recorder.drainWarnings("att-1")).thenReturn(List.of(
                ProctoringSession.RecruiterWarning.builder().message("Put the phone away").build()));

        ProctoringFeedbackResponse feedback = service.analyzeFrame("att-1", "cand-1", JPEG);

        assertEquals(1, feedback.getViolations().size());
        assertEquals(List.of("Put the phone away"), feedback.getRecruiterWarnings());
        verify(recorder, never()).saveViolationEvidence(any(), any(), any());
        verify(recorder, never()).recordEvent(any(), any(), any(), any(), any(), any());
        verify(recorder).saveLatestFrame(eq(active), any(), any());
    }

    @Test
    void framesForAFinishedAttemptAreNeverAnalysed() {
        AssessmentAttempt submitted = AssessmentAttempt.builder().attemptId("att-1").candidateId("cand-1").status(AttemptStatus.SUBMITTED).build();
        when(attemptService.getOwnedAttempt("att-1", "cand-1")).thenReturn(submitted);
        when(attemptService.refreshIfExpired(submitted)).thenReturn(submitted);

        ProctoringFeedbackResponse feedback = service.analyzeFrame("att-1", "cand-1", JPEG);

        assertEquals(AttemptStatus.SUBMITTED, feedback.getAttemptStatus());
        verifyNoInteractions(analysisClient, recorder);
    }

    @Test
    void nonImageUploadsAreRejectedBeforeReachingTheModels() {
        when(attemptService.getOwnedAttempt("att-1", "cand-1")).thenReturn(active);
        when(attemptService.refreshIfExpired(active)).thenReturn(active);

        assertThrows(IllegalArgumentException.class,
                () -> service.analyzeFrame("att-1", "cand-1", "data:text/html;base64,PHNjcmlwdD4="));
        verifyNoInteractions(analysisClient);
    }

    @Test
    void theBrowserCannotReportAiDetections() {
        BrowserEventRequest request = new BrowserEventRequest();
        request.setType(ProctoringEventType.PHONE_DETECTED);

        assertThrows(IllegalArgumentException.class, () -> service.recordBrowserEvent("att-1", "cand-1", request));
        verifyNoInteractions(recorder, attemptService);
    }

    @Test
    void tabSwitchIsRecordedWithItsDefaultSeverity() {
        when(attemptService.getOwnedAttempt("att-1", "cand-1")).thenReturn(active);
        when(attemptService.refreshIfExpired(active)).thenReturn(active);
        when(recorder.claimCooldown(eq("att-1"), eq(ProctoringEventType.TAB_SWITCH), any(), any())).thenReturn(true);
        when(recorder.drainWarnings("att-1")).thenReturn(List.of());
        BrowserEventRequest request = new BrowserEventRequest();
        request.setType(ProctoringEventType.TAB_SWITCH);

        service.recordBrowserEvent("att-1", "cand-1", request);

        verify(recorder).recordEvent(eq(active), eq(ProctoringEventType.TAB_SWITCH), eq(ProctoringSeverity.MEDIUM), anyString(), isNull(), isNull());
    }

    @Test
    void theExamPageReportsMicrophoneLossAndSustainedNoise() {
        when(attemptService.getOwnedAttempt("att-1", "cand-1")).thenReturn(active);
        when(attemptService.refreshIfExpired(active)).thenReturn(active);
        when(recorder.claimCooldown(eq("att-1"), any(), any(), any())).thenReturn(true);
        when(recorder.drainWarnings("att-1")).thenReturn(List.of());

        BrowserEventRequest micOff = new BrowserEventRequest();
        micOff.setType(ProctoringEventType.MICROPHONE_UNAVAILABLE);
        service.recordBrowserEvent("att-1", "cand-1", micOff);
        BrowserEventRequest noise = new BrowserEventRequest();
        noise.setType(ProctoringEventType.NOISE_DETECTED);
        noise.setDetail("about 3 seconds");
        service.recordBrowserEvent("att-1", "cand-1", noise);

        verify(recorder).recordEvent(eq(active), eq(ProctoringEventType.MICROPHONE_UNAVAILABLE), eq(ProctoringSeverity.MEDIUM),
                eq("Microphone was turned off or disconnected"), isNull(), isNull());
        verify(recorder).recordEvent(eq(active), eq(ProctoringEventType.NOISE_DETECTED), eq(ProctoringSeverity.LOW),
                eq("Sustained talking or noise picked up by the microphone (about 3 seconds)"), isNull(), isNull());
    }

    @Test
    void identityCanOnlyBeVerifiedBeforeTheTimerStarts() {
        when(attemptService.getOwnedAttempt("att-1", "cand-1")).thenReturn(active);

        assertThrows(InvalidAssessmentStateException.class, () -> service.registerReference("att-1", "cand-1", JPEG));
        verifyNoInteractions(analysisClient);
    }

    // ---- proctoring.allow-without-analysis (local development only) --------------------------

    private ProctoringService serviceAllowingNoAnalysis() {
        ProctoringProperties properties = new ProctoringProperties("http://localhost:8094", 1000, 1000, 5, 10, 2, 3, 20, 1_000_000, true);
        return new ProctoringService(attemptService, analysisClient, recorder, sessionRepository, properties);
    }

    private AssessmentAttempt notStarted() {
        return AssessmentAttempt.builder().attemptId("att-1").assignmentId("as-1").templateId("t-1").candidateId("cand-1")
                .status(AttemptStatus.NOT_STARTED).build();
    }

    @Test
    void withoutProctoringServiceVerificationIsBlockedByDefault() {
        when(attemptService.getOwnedAttempt("att-1", "cand-1")).thenReturn(notStarted());
        when(analysisClient.analyzeReference(JPEG)).thenThrow(new ProctoringUnavailableException("proctoring-service is unavailable"));

        assertThrows(ProctoringUnavailableException.class, () -> service.registerReference("att-1", "cand-1", JPEG));
        verify(attemptService, never()).markVerified(any());
    }

    @Test
    void allowedWithoutAnalysisTheCandidateIsVerifiedWithoutFaceChecks() {
        AssessmentAttempt attempt = notStarted();
        when(attemptService.getOwnedAttempt("att-1", "cand-1")).thenReturn(attempt);
        when(analysisClient.analyzeReference(JPEG)).thenThrow(new ProctoringUnavailableException("proctoring-service is unavailable"));

        ReferenceVerificationResponse response = serviceAllowingNoAnalysis().registerReference("att-1", "cand-1", JPEG);

        assertTrue(response.isAccepted());
        assertFalse(response.isIdentityVerificationAvailable());
        verify(recorder).saveReference(eq(attempt), any(), isNull(), eq(false));
        verify(attemptService).markVerified("att-1");
    }

    @Test
    void allowedWithoutAnalysisFramesKeepTheFeedLiveDeliverWarningsAndFlagNothing() {
        when(attemptService.getOwnedAttempt("att-1", "cand-1")).thenReturn(active);
        when(attemptService.refreshIfExpired(active)).thenReturn(active);
        when(sessionRepository.findById("att-1")).thenReturn(Optional.empty());
        when(analysisClient.analyzeFrame(eq(JPEG), isNull())).thenThrow(new ProctoringUnavailableException("proctoring-service is unavailable"));
        when(recorder.drainWarnings("att-1")).thenReturn(List.of(
                ProctoringSession.RecruiterWarning.builder().message("Please keep your face in view.").build()));

        ProctoringFeedbackResponse feedback = serviceAllowingNoAnalysis().analyzeFrame("att-1", "cand-1", JPEG);

        // The monitor's feed is live (that is what lastFrameAt drives) even though nothing was analysed.
        verify(recorder).saveLatestFrame(eq(active), any(), any());
        verify(recorder).recordFrameReceived(eq("att-1"), any());
        verify(recorder, never()).recordFrameAnalysis(any(), any(), anyBoolean(), anyBoolean());
        verify(recorder, never()).recordEvent(any(), any(), any(), any(), any(), any());
        assertEquals(List.of("Please keep your face in view."), feedback.getRecruiterWarnings());
    }
}
