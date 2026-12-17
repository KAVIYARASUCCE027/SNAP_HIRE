package com.snaphirepro.assessment.service;

import com.mongodb.client.result.UpdateResult;
import com.snaphirepro.assessment.config.ProctoringProperties;
import com.snaphirepro.assessment.dto.SaveAnswerRequest;
import com.snaphirepro.assessment.entity.AssessmentAssignment;
import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.AssessmentQuestion;
import com.snaphirepro.assessment.entity.AssessmentSection;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.AssignmentStatus;
import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.QuestionType;
import com.snaphirepro.assessment.exception.AssessmentNotEligibleException;
import com.snaphirepro.assessment.exception.InvalidAssessmentStateException;
import com.snaphirepro.assessment.exception.ResourceNotFoundException;
import com.snaphirepro.assessment.repository.AssessmentAssignmentRepository;
import com.snaphirepro.assessment.repository.AssessmentAttemptRepository;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import com.snaphirepro.assessment.repository.ProctoringSessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AssessmentAttemptServiceTest {

    @Mock private AssessmentAssignmentRepository assignmentRepository;
    @Mock private AssessmentAttemptRepository attemptRepository;
    @Mock private AssessmentTemplateRepository templateRepository;
    @Mock private ProctoringSessionRepository sessionRepository;
    @Mock private ProctoringRecorder proctoringRecorder;
    @Mock private MongoTemplate mongoTemplate;
    @Mock private CodeExecutionService codeExecutionService;

    private AssessmentAttemptService service;

    @BeforeEach
    void setUp() {
        ProctoringProperties properties = new ProctoringProperties("http://localhost:8094", 1000, 1000, 5, 10, 2, 3, 20, 1_000_000, false);
        service = new AssessmentAttemptService(assignmentRepository, attemptRepository, templateRepository, sessionRepository,
                new AttemptScoringService(), proctoringRecorder, properties, mongoTemplate, codeExecutionService);
    }

    private static AssessmentAssignment assignment(AssignmentStatus status, Instant start, Instant expiry, int used, int max) {
        return AssessmentAssignment.builder().assignmentId("as-1").templateId("t-1").candidateId("cand-1")
                .status(status).scheduledStart(start).expiryTime(expiry).attemptsUsed(used).maxAttempts(max).build();
    }

    @Test
    void timerIsCappedAtTheAssignmentWindow() {
        Instant now = Instant.parse("2026-09-14T10:00:00Z");
        assertEquals(now.plus(Duration.ofMinutes(60)), AssessmentAttemptService.computeDeadline(now, 60, now.plus(Duration.ofDays(1))));
        assertEquals(now.plus(Duration.ofMinutes(20)), AssessmentAttemptService.computeDeadline(now, 60, now.plus(Duration.ofMinutes(20))));
    }

    @Test
    void randomizedQuestionsStayInsideTheirOwnSection() {
        List<AssessmentQuestion> mcqs = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            mcqs.add(AssessmentQuestion.builder().questionId("m" + i).order(i).type(QuestionType.SINGLE_CHOICE).build());
        }
        AssessmentTemplate template = AssessmentTemplate.builder().randomizeQuestions(true).sections(new ArrayList<>(List.of(
                AssessmentSection.builder().sectionId("s2").order(1).questions(new ArrayList<>(List.of(
                        AssessmentQuestion.builder().questionId("code").order(0).type(QuestionType.CODING).build()))).build(),
                AssessmentSection.builder().sectionId("s1").order(0).questions(mcqs).build()))).build();

        List<String> order = AssessmentAttemptService.buildQuestionOrder(template, new Random(7));

        assertEquals(7, order.size());
        assertTrue(order.subList(0, 6).stream().allMatch(id -> id.startsWith("m")), "MCQ section comes first, shuffled within itself");
        assertEquals("code", order.get(6));
    }

    @Test
    void candidateCannotOpenSomeoneElsesAttempt() {
        when(attemptRepository.findByAttemptId("att-1"))
                .thenReturn(Optional.of(AssessmentAttempt.builder().attemptId("att-1").candidateId("victim").build()));

        assertThrows(ResourceNotFoundException.class, () -> service.getOwnedAttempt("att-1", "attacker"));
    }

    @Test
    void startingRequiresProctoringConsent() {
        Instant now = Instant.now();
        when(assignmentRepository.findByAssignmentId("as-1"))
                .thenReturn(Optional.of(assignment(AssignmentStatus.AVAILABLE, now.minusSeconds(60), now.plusSeconds(3600), 0, 1)));
        when(attemptRepository.findFirstByAssignmentIdAndStatusInOrderByAttemptNumberDesc(eq("as-1"), any())).thenReturn(Optional.empty());

        AssessmentNotEligibleException ex = assertThrows(AssessmentNotEligibleException.class,
                () -> service.startOrResume("as-1", "cand-1", false));
        assertTrue(ex.getMessage().contains("proctoring terms"));
        verify(attemptRepository, never()).save(any());
    }

    @Test
    void cannotStartBeforeTheScheduledWindowOpens() {
        Instant now = Instant.now();
        when(assignmentRepository.findByAssignmentId("as-1"))
                .thenReturn(Optional.of(assignment(AssignmentStatus.ASSIGNED, now.plusSeconds(3600), now.plusSeconds(7200), 0, 1)));
        when(attemptRepository.findFirstByAssignmentIdAndStatusInOrderByAttemptNumberDesc(eq("as-1"), any())).thenReturn(Optional.empty());

        assertThrows(AssessmentNotEligibleException.class, () -> service.startOrResume("as-1", "cand-1", true));
    }

    @Test
    void cannotStartOnceEveryAttemptIsUsed() {
        Instant now = Instant.now();
        when(assignmentRepository.findByAssignmentId("as-1"))
                .thenReturn(Optional.of(assignment(AssignmentStatus.SUBMITTED, now.minusSeconds(60), now.plusSeconds(3600), 1, 1)));
        when(attemptRepository.findFirstByAssignmentIdAndStatusInOrderByAttemptNumberDesc(eq("as-1"), any())).thenReturn(Optional.empty());

        AssessmentNotEligibleException ex = assertThrows(AssessmentNotEligibleException.class,
                () -> service.startOrResume("as-1", "cand-1", true));
        assertTrue(ex.getMessage().contains("all 1 attempt"));
    }

    @Test
    void timerCannotStartUntilIdentityIsVerified() {
        Instant now = Instant.now();
        when(attemptRepository.findByAttemptId("att-1")).thenReturn(Optional.of(AssessmentAttempt.builder()
                .attemptId("att-1").assignmentId("as-1").candidateId("cand-1").status(AttemptStatus.NOT_STARTED).build()));
        when(assignmentRepository.findByAssignmentId("as-1"))
                .thenReturn(Optional.of(assignment(AssignmentStatus.VERIFICATION_PENDING, now.minusSeconds(60), now.plusSeconds(3600), 0, 1)));

        InvalidAssessmentStateException ex = assertThrows(InvalidAssessmentStateException.class, () -> service.begin("att-1", "cand-1"));
        assertTrue(ex.getMessage().contains("identity verification"));
        verify(mongoTemplate, never()).findAndModify(any(Query.class), any(Update.class), any(FindAndModifyOptions.class), eq(AssessmentAttempt.class));
    }

    @Test
    void answerLandingAfterTheDeadlineIsRejectedByTheAtomicUpdate() {
        // The attempt still looked ACTIVE when read, but MongoDB's conditional update (status ACTIVE
        // AND deadline in the future) matched nothing — e.g. a submission won the race.
        when(attemptRepository.findByAttemptId("att-1")).thenReturn(Optional.of(AssessmentAttempt.builder()
                .attemptId("att-1").candidateId("cand-1").status(AttemptStatus.ACTIVE)
                .scheduledDeadline(Instant.now().plusSeconds(120)).questionOrder(new ArrayList<>(List.of("q-1"))).build()));
        when(mongoTemplate.updateFirst(any(Query.class), any(Update.class), eq(AssessmentAttempt.class)))
                .thenReturn(UpdateResult.acknowledged(0, 0L, null));

        SaveAnswerRequest request = new SaveAnswerRequest();
        request.setQuestionId("q-1");
        request.setTextAnswer("late");

        assertThrows(InvalidAssessmentStateException.class, () -> service.saveAnswer("att-1", "cand-1", request));
    }

    @Test
    void answersForQuestionsOutsideTheAttemptAreRejected() {
        when(attemptRepository.findByAttemptId("att-1")).thenReturn(Optional.of(AssessmentAttempt.builder()
                .attemptId("att-1").candidateId("cand-1").status(AttemptStatus.ACTIVE)
                .scheduledDeadline(Instant.now().plusSeconds(120)).questionOrder(new ArrayList<>(List.of("q-1"))).build()));

        SaveAnswerRequest request = new SaveAnswerRequest();
        request.setQuestionId("q-from-another-template");

        assertThrows(ResourceNotFoundException.class, () -> service.saveAnswer("att-1", "cand-1", request));
        verifyNoInteractions(mongoTemplate);
    }
}
