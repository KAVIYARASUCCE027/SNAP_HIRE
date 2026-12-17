package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.client.PistonClient;
import com.snaphirepro.assessment.client.dto.PistonExecuteResponse;
import com.snaphirepro.assessment.config.PistonProperties;
import com.snaphirepro.assessment.entity.AssessmentQuestion;
import com.snaphirepro.assessment.entity.AssessmentSection;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.CandidateAnswer;
import com.snaphirepro.assessment.entity.CodeEvaluation;
import com.snaphirepro.assessment.entity.CodeVerdict;
import com.snaphirepro.assessment.entity.CodingProblem;
import com.snaphirepro.assessment.entity.QuestionType;
import com.snaphirepro.assessment.entity.TestCase;
import com.snaphirepro.assessment.entity.TestCaseRunResult;
import com.snaphirepro.assessment.exception.CodeExecutionUnavailableException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** The judge, against Piston responses shaped like the ones the real runtimes return (probed 2026-11-15). */
@ExtendWith(MockitoExtension.class)
class CodeExecutionServiceTest {

    @Mock
    private PistonClient piston;

    private CodeExecutionService service;

    @BeforeEach
    void setUp() {
        PistonProperties properties = new PistonProperties("http://piston:2000", 1000, 40_000, 2, 65_536, 65_536, false, Map.of());
        service = new CodeExecutionService(piston, properties);
    }

    @AfterEach
    void tearDown() {
        service.shutdown();
    }

    // ---- fixtures ---------------------------------------------------------------------------

    private static TestCase sample(String id, String input, String expected) {
        return TestCase.builder().testCaseId(id).hidden(false).input(input).expectedOutput(expected).build();
    }

    private static TestCase hidden(String id, String input, String expected, double marks) {
        return TestCase.builder().testCaseId(id).hidden(true).input(input).expectedOutput(expected).marks(marks).build();
    }

    private static CodingProblem problem(TestCase... cases) {
        return CodingProblem.builder().timeLimitMs(2000).memoryLimitMb(256).testCases(new ArrayList<>(List.of(cases))).build();
    }

    private static PistonExecuteResponse response(PistonExecuteResponse.Stage compile, PistonExecuteResponse.Stage run) {
        PistonExecuteResponse response = new PistonExecuteResponse();
        response.setCompile(compile);
        response.setRun(run);
        return response;
    }

    private static PistonExecuteResponse.Stage stage(Integer code, String status, String signal, String stdout, String stderr, Long memory) {
        PistonExecuteResponse.Stage stage = new PistonExecuteResponse.Stage();
        stage.setCode(code);
        stage.setStatus(status);
        stage.setSignal(signal);
        stage.setStdout(stdout);
        stage.setStderr(stderr);
        stage.setMemory(memory);
        stage.setWallTime(42.0);
        stage.setCpuTime(30.0);
        return stage;
    }

    private static PistonExecuteResponse printed(String stdout) {
        return response(null, stage(0, null, null, stdout, "", 20_000_000L));
    }

    /** Answers each job by its stdin, like a real program would. */
    private void programAnswers(Function<String, PistonExecuteResponse> byStdin) {
        when(piston.execute(any())).thenAnswer(invocation -> {
            Map<String, Object> request = invocation.getArgument(0);
            return byStdin.apply((String) request.get("stdin"));
        });
    }

    // ---- comparing output ---------------------------------------------------------------------

    @Test
    void outputDifferingOnlyInLineEndingsAndTrailingWhitespaceIsAccepted() {
        programAnswers(stdin -> printed("5  \r\n\n"));

        CodeEvaluation evaluation = service.evaluate(problem(sample("t1", "2 3", "5\n")), CodeLanguage.PYTHON, "print(5)");

        assertEquals(CodeVerdict.ACCEPTED, evaluation.getVerdict());
        assertTrue(evaluation.allPassed());
    }

    @Test
    void differentOutputIsAWrongAnswerAndLeadingSpacesCount() {
        programAnswers(stdin -> printed(" 5\n"));

        CodeEvaluation evaluation = service.evaluate(problem(sample("t1", "2 3", "5")), CodeLanguage.PYTHON, "print(' 5')");

        assertEquals(CodeVerdict.WRONG_ANSWER, evaluation.getVerdict());
        assertEquals(0, evaluation.getPassedCount());
        assertEquals(" 5\n", evaluation.getResults().get(0).getActualOutput());
    }

    // ---- evaluating every case ----------------------------------------------------------------

    @Test
    void evaluationRunsHiddenCasesAndWeighsThemByTheirMarks() {
        programAnswers(stdin -> printed(stdin.equals("big") ? "wrong" : stdin));

        CodeEvaluation evaluation = service.evaluate(problem(
                hidden("h1", "a", "a", 2), hidden("h2", "b", "b", 3), hidden("h3", "big", "big", 5)), CodeLanguage.CPP, "code");

        assertEquals(3, evaluation.getTotalCount());
        assertEquals(2, evaluation.getPassedCount());
        assertEquals(5.0, evaluation.getPassedWeight());
        assertEquals(10.0, evaluation.getTotalWeight());
        // The first failing case decides the verdict, as on LeetCode.
        assertEquals(CodeVerdict.WRONG_ANSWER, evaluation.getVerdict());
        assertTrue(evaluation.isComplete());
        verify(piston, times(3)).execute(any());
    }

    @Test
    void casesWithoutMarksCountEqually() {
        programAnswers(stdin -> printed(stdin));

        CodeEvaluation evaluation = service.evaluate(problem(sample("t1", "a", "a"), sample("t2", "b", "x")), CodeLanguage.PYTHON, "code");

        assertEquals(1.0, evaluation.getPassedWeight());
        assertEquals(2.0, evaluation.getTotalWeight());
    }

    // ---- verdicts -----------------------------------------------------------------------------

    @Test
    void cppCompileErrorFailsEveryCaseAfterOneJob() {
        PistonExecuteResponse.Stage compile = stage(1, "RE", null, "",
                "main.cpp:1:20: error: 'x' was not declared in this scope\nchmod: cannot access 'a.out': No such file or directory\n", null);
        when(piston.execute(any())).thenReturn(response(compile, compile));

        CodeEvaluation evaluation = service.evaluate(problem(sample("t1", "1", "1"), hidden("h1", "2", "2", 0), hidden("h2", "3", "3", 0)),
                CodeLanguage.CPP, "int main(){ return x; }");

        assertEquals(CodeVerdict.COMPILATION_ERROR, evaluation.getVerdict());
        assertTrue(evaluation.getResults().stream().allMatch(r -> r.getVerdict() == CodeVerdict.COMPILATION_ERROR));
        assertTrue(evaluation.getCompileOutput().contains("'x' was not declared"));
        assertFalse(evaluation.getCompileOutput().contains("chmod"));
        verify(piston, times(1)).execute(any());
    }

    @Test
    void javaCompileErrorsArriveInTheRunStage() {
        when(piston.execute(any())).thenReturn(response(null,
                stage(1, "RE", null, "", "Main.java:1: error: ';' expected\n1 error\nerror: compilation failed\n", 57_000_000L)));

        CodeEvaluation evaluation = service.evaluate(problem(sample("t1", "", "1")), CodeLanguage.JAVA, "class Main {}");

        assertEquals(CodeVerdict.COMPILATION_ERROR, evaluation.getVerdict());
    }

    @Test
    void aPythonSyntaxErrorIsACompilationErrorButAnExceptionIsARuntimeError() {
        programAnswers(stdin -> stdin.equals("syntax")
                ? response(null, stage(1, "RE", null, "", "  File \"main.py\", line 1\nSyntaxError: '(' was never closed\n", 5_000_000L))
                : response(null, stage(1, "RE", null, "", "ZeroDivisionError: division by zero\n", 5_000_000L)));

        assertEquals(CodeVerdict.COMPILATION_ERROR,
                service.evaluate(problem(sample("t1", "syntax", "1")), CodeLanguage.PYTHON, "code").getVerdict());
        assertEquals(CodeVerdict.RUNTIME_ERROR,
                service.evaluate(problem(sample("t1", "crash", "1")), CodeLanguage.PYTHON, "code").getVerdict());
    }

    @Test
    void timeoutsAndMemoryKillsGetTheirOwnVerdicts() {
        long limitBytes = 256L * 1024 * 1024;
        programAnswers(stdin -> switch (stdin) {
            case "loop" -> response(null, stage(null, "TO", "SIGKILL", "", "", 3_000_000L));
            case "alloc" -> response(null, stage(137, "RE", null, "", "run: line 3: Killed\n", limitBytes - 1024));
            default -> response(null, stage(null, "OL", "SIGKILL", "x".repeat(100), "", 3_000_000L));
        });

        assertEquals(CodeVerdict.TIME_LIMIT_EXCEEDED,
                service.evaluate(problem(sample("t1", "loop", "1")), CodeLanguage.PYTHON, "code").getVerdict());
        assertEquals(CodeVerdict.MEMORY_LIMIT_EXCEEDED,
                service.evaluate(problem(sample("t1", "alloc", "1")), CodeLanguage.PYTHON, "code").getVerdict());
        assertEquals(CodeVerdict.OUTPUT_LIMIT_EXCEEDED,
                service.evaluate(problem(sample("t1", "spam", "1")), CodeLanguage.PYTHON, "code").getVerdict());
    }

    @Test
    void aSandboxFailureLeavesTheEvaluationIncomplete() {
        when(piston.execute(any())).thenReturn(response(null, stage(null, "XX", null, "", "", null)));

        CodeEvaluation evaluation = service.evaluate(problem(sample("t1", "1", "1")), CodeLanguage.PYTHON, "code");

        assertEquals(CodeVerdict.INTERNAL_ERROR, evaluation.getVerdict());
        assertFalse(evaluation.isComplete());
    }

    // ---- run (samples + custom input) ----------------------------------------------------------

    @Test
    void runUsesOnlyTheSampleCasesPlusTheCustomInput() {
        programAnswers(stdin -> printed("echo:" + stdin));

        CodeExecutionService.RunResult result = service.runSamples(
                problem(sample("t1", "a", "echo:a"), hidden("h1", "secret", "echo:secret", 0)), CodeLanguage.PYTHON, "code", "mine");

        assertEquals(1, result.results().size());
        assertEquals("t1", result.results().get(0).getTestCaseId());
        assertTrue(result.results().get(0).isPassed());
        assertEquals("echo:mine", result.custom().getActualOutput());
        assertFalse(result.custom().isPassed(), "custom input has no expected output to pass");
        assertEquals(CodeVerdict.ACCEPTED, result.verdict());
        verify(piston, times(2)).execute(any());
    }

    @Test
    void aCandidateNeverSeesAHiddenCase() {
        TestCaseRunResult hiddenResult = TestCaseRunResult.builder().testCaseId("h1").hidden(true).verdict(CodeVerdict.WRONG_ANSWER)
                .input("secret input").expectedOutput("42").actualOutput("41").errorOutput("printed the input").timeMs(5L).build();

        TestCaseRunResult redacted = hiddenResult.redactedForCandidate();

        assertNull(redacted.getInput());
        assertNull(redacted.getExpectedOutput());
        assertNull(redacted.getActualOutput());
        assertNull(redacted.getErrorOutput());
        assertEquals(CodeVerdict.WRONG_ANSWER, redacted.getVerdict());
    }

    // ---- limits and requests --------------------------------------------------------------------

    @Test
    void limitsAreAdjustedPerLanguageAndCapped() {
        CodingProblem twoSeconds = problem();
        assertEquals(new CodeExecutionService.Limits(2100, 2100, 256L * 1024 * 1024), CodeExecutionService.limitsFor(twoSeconds, CodeLanguage.CPP));
        // Java: 2 x 2000 + 2500 ms wall, 1.5x that in CPU (capped), and at least 512 MB for the JVM.
        assertEquals(new CodeExecutionService.Limits(6500, 9750, 512L * 1024 * 1024), CodeExecutionService.limitsFor(twoSeconds, CodeLanguage.JAVA));

        CodingProblem slow = CodingProblem.builder().timeLimitMs(8000).memoryLimitMb(4096).build();
        CodeExecutionService.Limits capped = CodeExecutionService.limitsFor(slow, CodeLanguage.PYTHON);
        assertEquals(10_000, capped.wallMs());
        assertEquals(1024L * 1024 * 1024, capped.memoryBytes());
    }

    @Test
    void theJobUsesTheConfiguredRuntimeAndPistonsFileNaming() {
        when(piston.execute(any())).thenReturn(printed("5"));

        service.evaluate(problem(sample("t1", "2 3", "5")), CodeLanguage.JAVA, "class Main {}");

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> request = ArgumentCaptor.forClass(Map.class);
        verify(piston).execute(request.capture());
        assertEquals("java", request.getValue().get("language"));
        assertEquals("15.0.2", request.getValue().get("version"));
        assertEquals("2 3", request.getValue().get("stdin"));
        assertEquals(6500, request.getValue().get("run_timeout"));
        @SuppressWarnings("unchecked")
        Map<String, Object> file = ((List<Map<String, Object>>) request.getValue().get("files")).get(0);
        assertEquals("Main", file.get("name"), "Piston's java script renames the file to <name>.java");
    }

    @Test
    void anUnreachableRunnerFailsEvaluateButOnlyDefersEvaluateOrDefer() {
        when(piston.execute(any())).thenThrow(new CodeExecutionUnavailableException("The code runner is unavailable."));
        CodingProblem problem = problem(sample("t1", "1", "1"));

        assertThrows(CodeExecutionUnavailableException.class, () -> service.evaluate(problem, CodeLanguage.PYTHON, "code"));
        CodeEvaluation deferred = service.evaluateOrDefer(problem, CodeLanguage.PYTHON, "code");
        assertFalse(deferred.isComplete());
        assertEquals(CodeExecutionService.codeHash("python", "code"), deferred.getCodeHash());
    }

    // ---- scoring an ended attempt ---------------------------------------------------------------

    private static AssessmentQuestion codingQuestion(String id, CodingProblem problem) {
        return AssessmentQuestion.builder().questionId(id).type(QuestionType.CODING).title(id).marks(10).codingProblem(problem).build();
    }

    @Test
    void finalEvaluationsReuseAMatchingSubmissionAndJudgeEverythingElse() {
        programAnswers(stdin -> printed(stdin));
        CodingProblem echo = problem(sample("t1", "a", "a"));
        AssessmentTemplate template = AssessmentTemplate.builder().templateId("t").sections(new ArrayList<>(List.of(
                AssessmentSection.builder().sectionId("s").title("S").questions(new ArrayList<>(List.of(
                        codingQuestion("submitted", echo), codingQuestion("edited", echo), codingQuestion("never", echo),
                        codingQuestion("blank", echo)))).build()))).build();

        Map<String, CandidateAnswer> answers = new HashMap<>();
        answers.put("submitted", CandidateAnswer.builder().language("python").code("same").build());
        answers.put("edited", CandidateAnswer.builder().language("python").code("changed after submitting").build());
        answers.put("never", CandidateAnswer.builder().language("python").code("never submitted").build());
        answers.put("blank", CandidateAnswer.builder().language("python").code("   ").build());
        CodeEvaluation submitted = CodeEvaluation.builder().language("python").codeHash(CodeExecutionService.codeHash("python", "same"))
                .verdict(CodeVerdict.ACCEPTED).passedCount(1).totalCount(1).complete(true).build();
        CodeEvaluation stale = CodeEvaluation.builder().language("python").codeHash(CodeExecutionService.codeHash("python", "old"))
                .verdict(CodeVerdict.WRONG_ANSWER).totalCount(1).complete(true).build();

        Map<String, CodeEvaluation> result = service.finalEvaluations(template, answers, Map.of("submitted", submitted, "edited", stale));

        assertSame(submitted, result.get("submitted"));
        assertTrue(CodeExecutionService.judgesAnswer(result.get("edited"), answers.get("edited")));
        assertTrue(CodeExecutionService.judgesAnswer(result.get("never"), answers.get("never")));
        assertNull(result.get("blank"));
        verify(piston, times(2)).execute(any());
    }

    @Test
    void aLanguageTheQuestionDoesNotAllowIsLeftForReview() {
        CodingProblem pythonOnly = problem(sample("t1", "a", "a"));
        pythonOnly.setAllowedLanguages(new ArrayList<>(List.of("python")));
        AssessmentTemplate template = AssessmentTemplate.builder().templateId("t").sections(new ArrayList<>(List.of(
                AssessmentSection.builder().sectionId("s").title("S").questions(new ArrayList<>(List.of(
                        codingQuestion("q", pythonOnly)))).build()))).build();

        Map<String, CodeEvaluation> result = service.finalEvaluations(template,
                Map.of("q", CandidateAnswer.builder().language("java").code("class Main {}").build()), Map.of());

        assertFalse(result.get("q").isComplete());
        verifyNoInteractions(piston);
    }

    @Test
    void allowedLanguagesFallBackFromTheQuestionToTheAssessmentToAll() {
        CodingProblem own = CodingProblem.builder().allowedLanguages(new ArrayList<>(List.of("java", "cpp"))).build();
        CodingProblem none = CodingProblem.builder().build();

        assertEquals(List.of("java", "cpp"), CodeExecutionService.effectiveLanguages(own, List.of("python")));
        assertEquals(List.of("python"), CodeExecutionService.effectiveLanguages(none, List.of("python", "cobol")));
        assertEquals(CodeLanguage.ids(), CodeExecutionService.effectiveLanguages(none, List.of()));
        assertThrows(IllegalArgumentException.class, () -> CodeExecutionService.requireAllowedLanguage("python", own, List.of()));
    }
}
