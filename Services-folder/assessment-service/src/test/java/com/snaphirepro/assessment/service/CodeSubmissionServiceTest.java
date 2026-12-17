package com.snaphirepro.assessment.service;

import com.mongodb.client.result.UpdateResult;
import com.snaphirepro.assessment.dto.CodeRunRequest;
import com.snaphirepro.assessment.dto.CodeRunResponse;
import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.AssessmentQuestion;
import com.snaphirepro.assessment.entity.AssessmentSection;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.CandidateAnswer;
import com.snaphirepro.assessment.entity.CodeEvaluation;
import com.snaphirepro.assessment.entity.CodeVerdict;
import com.snaphirepro.assessment.entity.CodingProblem;
import com.snaphirepro.assessment.entity.QuestionType;
import com.snaphirepro.assessment.entity.TestCaseRunResult;
import com.snaphirepro.assessment.exception.InvalidAssessmentStateException;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CodeSubmissionServiceTest {

    @Mock private AssessmentAttemptService attemptService;
    @Mock private AssessmentTemplateRepository templateRepository;
    @Mock private CodeExecutionService codeExecutionService;
    @Mock private MongoTemplate mongoTemplate;

    private CodeSubmissionService service;
    private AssessmentAttempt attempt;
    private CodingProblem problem;

    @BeforeEach
    void setUp() {
        service = new CodeSubmissionService(attemptService, templateRepository, codeExecutionService, mongoTemplate);
        problem = CodingProblem.builder().allowedLanguages(new ArrayList<>(List.of("python", "java"))).build();
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("q1").type(QuestionType.CODING).title("Sum").marks(10)
                .codingProblem(problem).build();
        AssessmentTemplate template = AssessmentTemplate.builder().templateId("t1").sections(new ArrayList<>(List.of(
                AssessmentSection.builder().sectionId("s1").title("S").questions(new ArrayList<>(List.of(coding))).build()))).build();
        attempt = AssessmentAttempt.builder().attemptId("att-1").templateId("t1").candidateId("cand-1").status(AttemptStatus.ACTIVE)
                .scheduledDeadline(Instant.now().plusSeconds(600)).questionOrder(new ArrayList<>(List.of("q1"))).build();

        lenient().when(attemptService.getOwnedAttempt("att-1", "cand-1")).thenReturn(attempt);
        lenient().when(attemptService.refreshIfExpired(attempt)).thenReturn(attempt);
        lenient().when(templateRepository.findByTemplateId("t1")).thenReturn(Optional.of(template));
    }

    private static CodeRunRequest request(String language, String code) {
        CodeRunRequest request = new CodeRunRequest();
        request.setLanguage(language);
        request.setCode(code);
        return request;
    }

    @Test
    void submitSavesTheCodeStoresTheEvaluationAndHidesHiddenCases() {
        CodeEvaluation evaluation = CodeEvaluation.builder().language("python").codeHash(CodeExecutionService.codeHash("python", "print(5)"))
                .verdict(CodeVerdict.WRONG_ANSWER).passedCount(1).totalCount(2).complete(true)
                .results(new ArrayList<>(List.of(
                        TestCaseRunResult.builder().testCaseId("t1").verdict(CodeVerdict.ACCEPTED).passed(true).input("2 3").expectedOutput("5").build(),
                        TestCaseRunResult.builder().testCaseId("h1").hidden(true).verdict(CodeVerdict.WRONG_ANSWER).input("secret").expectedOutput("9").actualOutput("5").build())))
                .build();
        when(codeExecutionService.evaluate(problem, CodeLanguage.PYTHON, "print(5)")).thenReturn(evaluation);
        when(mongoTemplate.updateFirst(any(Query.class), any(Update.class), eq(AssessmentAttempt.class)))
                .thenReturn(UpdateResult.acknowledged(1, 1L, null));

        CodeRunResponse response = service.submit("att-1", "cand-1", "q1", request("python", "print(5)"));

        ArgumentCaptor<Update> updates = ArgumentCaptor.forClass(Update.class);
        verify(mongoTemplate, times(2)).updateFirst(any(Query.class), updates.capture(), eq(AssessmentAttempt.class));
        CandidateAnswer saved = (CandidateAnswer) updates.getAllValues().get(0).getUpdateObject().get("$set", org.bson.Document.class).get("answers.q1");
        assertEquals("print(5)", saved.getCode());
        assertEquals("python", saved.getLanguage());
        assertSame(evaluation, updates.getAllValues().get(1).getUpdateObject().get("$set", org.bson.Document.class).get("codeEvaluations.q1"));

        assertEquals(CodeVerdict.WRONG_ANSWER, response.getVerdict());
        assertEquals("2 3", response.getResults().get(0).getInput(), "sample cases stay visible");
        assertNull(response.getResults().get(1).getInput(), "hidden inputs never reach the candidate");
        assertNull(response.getResults().get(1).getActualOutput());
        assertTrue(response.getCurrent());
    }

    @Test
    void submitAfterTheDeadlineIsRejectedBeforeAnythingRuns() {
        when(mongoTemplate.updateFirst(any(Query.class), any(Update.class), eq(AssessmentAttempt.class)))
                .thenReturn(UpdateResult.acknowledged(0, 0L, null));

        assertThrows(InvalidAssessmentStateException.class, () -> service.submit("att-1", "cand-1", "q1", request("python", "print(5)")));
        verify(codeExecutionService, never()).evaluate(any(), any(), any());
    }

    @Test
    void runIsRefusedOnceTheAttemptHasEnded() {
        attempt.setStatus(AttemptStatus.SUBMITTED);

        assertThrows(InvalidAssessmentStateException.class, () -> service.run("att-1", "cand-1", "q1", request("python", "print(1)")));
        verifyNoInteractions(codeExecutionService);
    }

    @Test
    void runIsRefusedForALanguageTheQuestionDoesNotAllow() {
        assertThrows(IllegalArgumentException.class, () -> service.run("att-1", "cand-1", "q1", request("cpp", "int main(){}")));
        verify(codeExecutionService, never()).runSamples(any(), any(), any(), any());
    }
}
