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
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.Collectors;

/**
 * Runs and judges candidates' code on Piston, LeetCode-style: the program reads a test case's
 * input on stdin, and its stdout must equal the expected output (line endings and trailing
 * whitespace aside). Every test case is its own sandboxed Piston job, with the question's time and
 * memory limits adjusted per language (see {@link CodeLanguage}).
 *
 * "Run" uses only the sample cases (plus any custom input) and stores nothing. "Evaluate" runs
 * every case, hidden ones included; its result is what scores the question.
 *
 * At most piston.max-concurrent-executions jobs run at once across the whole service, so a burst of
 * submissions queues here instead of overloading the runner.
 */
@Slf4j
@Service
public class CodeExecutionService {

    static final int DEFAULT_TIME_LIMIT_MS = 2000;
    static final int DEFAULT_MEMORY_LIMIT_MB = 256;
    /** Piston's configured ceilings (PISTON_RUN_TIMEOUT / PISTON_RUN_CPU_TIME, PISTON_COMPILE_*). */
    static final int MAX_RUN_MS = 10_000;
    static final int COMPILE_LIMIT_MS = 20_000;
    static final int MAX_MEMORY_MB = 1024;
    /** Kept per input/output/error text: enough to see what went wrong without bloating the attempt. */
    static final int MAX_KEPT_CHARS = 4_000;
    private static final long SLOT_WAIT_SECONDS = 90;

    public record Limits(int wallMs, int cpuMs, long memoryBytes) {
    }

    /** A "Run": the sample cases' results, and the custom input's when one was given. */
    public record RunResult(CodeVerdict verdict, String compileOutput, List<TestCaseRunResult> results, TestCaseRunResult custom) {
    }

    record CaseSpec(String testCaseId, boolean hidden, String input, String expected, double weight) {
        static CaseSpec custom(String input) {
            return new CaseSpec(null, false, input, null, 0);
        }

        TestCaseRunResult result(CodeVerdict verdict, String actual, String error, Long timeMs, Long memoryKb) {
            return TestCaseRunResult.builder()
                    .testCaseId(testCaseId)
                    .hidden(hidden)
                    .verdict(verdict)
                    // Custom input has no expected output, so it can't "pass", only run.
                    .passed(verdict == CodeVerdict.ACCEPTED && expected != null)
                    .input(truncate(input))
                    .expectedOutput(truncate(expected))
                    .actualOutput(truncate(actual))
                    .errorOutput(truncate(error))
                    .timeMs(timeMs)
                    .memoryKb(memoryKb)
                    .weight(weight)
                    .build();
        }
    }

    private final PistonClient piston;
    private final PistonProperties properties;
    private final Semaphore slots;
    private final ExecutorService executor;

    public CodeExecutionService(PistonClient piston, PistonProperties properties) {
        this.piston = piston;
        this.properties = properties;
        int concurrency = Math.max(1, properties.maxConcurrentExecutions());
        this.slots = new Semaphore(concurrency, true);
        this.executor = Executors.newFixedThreadPool(concurrency, runnable -> {
            Thread thread = new Thread(runnable, "code-runner");
            thread.setDaemon(true);
            return thread;
        });
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }

    // ============================================================
    // Public API
    // ============================================================

    public RunResult runSamples(CodingProblem problem, CodeLanguage language, String code, String customInput) {
        List<CaseSpec> cases = new ArrayList<>();
        for (TestCase testCase : testCases(problem)) {
            if (!testCase.isHidden()) {
                cases.add(new CaseSpec(testCase.getTestCaseId(), false, testCase.getInput(), testCase.getExpectedOutput(), 1));
            }
        }
        boolean hasCustom = customInput != null;
        if (hasCustom) {
            cases.add(CaseSpec.custom(customInput));
        }
        if (cases.isEmpty()) {
            throw new IllegalArgumentException("This question has no sample test cases. Enter your own input to run your code.");
        }

        List<TestCaseRunResult> results = runCases(language, code, limitsFor(problem, language), cases);
        TestCaseRunResult custom = hasCustom ? results.remove(results.size() - 1) : null;
        List<TestCaseRunResult> judged = results.isEmpty() && custom != null ? List.of(custom) : results;
        return new RunResult(overallVerdict(judged), compileOutput(judged), results, custom);
    }

    /** Judges the code against every test case. Throws CodeExecutionUnavailableException if the runner is down. */
    public CodeEvaluation evaluate(CodingProblem problem, CodeLanguage language, String code) {
        List<TestCase> testCases = testCases(problem);
        if (testCases.isEmpty()) {
            // Publishing requires test cases, so this is a question edited into an unjudgeable state.
            return incomplete(language.id(), code);
        }
        // Test case marks weight partial credit. When none has marks, every case counts the same.
        boolean weighted = testCases.stream().anyMatch(tc -> tc.getMarks() > 0);
        List<CaseSpec> cases = testCases.stream()
                .map(tc -> new CaseSpec(tc.getTestCaseId(), tc.isHidden(), tc.getInput(), tc.getExpectedOutput(),
                        weighted ? Math.max(0, tc.getMarks()) : 1))
                .toList();

        List<TestCaseRunResult> results = runCases(language, code, limitsFor(problem, language), cases);
        boolean sandboxFailed = results.stream().anyMatch(r -> r.getVerdict() == CodeVerdict.INTERNAL_ERROR);
        return CodeEvaluation.builder()
                .language(language.id())
                .codeHash(codeHash(language.id(), code))
                .verdict(overallVerdict(results))
                .passedCount((int) results.stream().filter(TestCaseRunResult::isPassed).count())
                .totalCount(results.size())
                .passedWeight(results.stream().filter(TestCaseRunResult::isPassed).mapToDouble(TestCaseRunResult::getWeight).sum())
                .totalWeight(results.stream().mapToDouble(TestCaseRunResult::getWeight).sum())
                .compileOutput(compileOutput(results))
                .results(results)
                .evaluatedAt(Instant.now())
                .complete(!sandboxFailed)
                .build();
    }

    /** Like evaluate, but an outage yields an incomplete evaluation (manual review) instead of an exception. */
    public CodeEvaluation evaluateOrDefer(CodingProblem problem, CodeLanguage language, String code) {
        try {
            return evaluate(problem, language, code);
        } catch (CodeExecutionUnavailableException e) {
            log.warn("Could not judge a {} answer, leaving it for manual review: {}", language.id(), e.getMessage());
            return incomplete(language.id(), code);
        }
    }

    /**
     * The evaluations that score an ended attempt: for each answered coding/debugging question, the
     * latest submitted evaluation when it judged exactly the final code, otherwise a fresh judgement
     * of the final code. So a candidate who never pressed "Submit" on a question is still scored.
     */
    public Map<String, CodeEvaluation> finalEvaluations(AssessmentTemplate template, Map<String, CandidateAnswer> answers,
                                                        Map<String, CodeEvaluation> existing) {
        Map<String, CodeEvaluation> result = new LinkedHashMap<>(existing != null ? existing : Map.of());
        Map<String, CandidateAnswer> safeAnswers = answers != null ? answers : Map.of();
        for (AssessmentSection section : template.getSections()) {
            for (AssessmentQuestion question : section.getQuestions()) {
                if (!isJudged(question)) {
                    continue;
                }
                CandidateAnswer answer = safeAnswers.get(question.getQuestionId());
                if (answer == null || !answer.isAnswered(question.getType())) {
                    continue;
                }
                CodeEvaluation latest = result.get(question.getQuestionId());
                if (latest != null && latest.isComplete() && judgesAnswer(latest, answer)) {
                    continue;
                }
                CodeLanguage language = CodeLanguage.fromId(answer.getLanguage()).orElse(null);
                boolean allowed = language != null
                        && effectiveLanguages(question.getCodingProblem(), template.getAllowedLanguages()).contains(language.id());
                result.put(question.getQuestionId(), allowed
                        ? evaluateOrDefer(question.getCodingProblem(), language, answer.getCode())
                        : incomplete(answer.getLanguage(), answer.getCode()));
            }
        }
        return result;
    }

    public void checkSizes(String code, String customInput) {
        if (code == null || code.isBlank()) {
            throw new IllegalArgumentException("Write some code first.");
        }
        if (code.getBytes(StandardCharsets.UTF_8).length > properties.maxCodeBytes()) {
            throw new IllegalArgumentException("Your code is longer than the " + properties.maxCodeBytes() / 1024 + " KB limit.");
        }
        if (customInput != null && customInput.getBytes(StandardCharsets.UTF_8).length > properties.maxInputBytes()) {
            throw new IllegalArgumentException("Custom input is longer than the " + properties.maxInputBytes() / 1024 + " KB limit.");
        }
    }

    // ============================================================
    // Static helpers (shared with scoring and the candidate view)
    // ============================================================

    public static boolean isJudged(AssessmentQuestion question) {
        return (question.getType() == QuestionType.CODING || question.getType() == QuestionType.DEBUGGING)
                && question.getCodingProblem() != null;
    }

    /** Which language and code an evaluation judged, so a later edit is never scored on an old result. */
    public static String codeHash(String languageId, String code) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(String.valueOf(languageId).getBytes(StandardCharsets.UTF_8));
            digest.update((byte) 0);
            digest.update(String.valueOf(code).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    public static boolean judgesAnswer(CodeEvaluation evaluation, CandidateAnswer answer) {
        return evaluation != null && answer != null && answer.getCode() != null
                && Objects.equals(evaluation.getCodeHash(), codeHash(answer.getLanguage(), answer.getCode()));
    }

    /** The question's own languages, else the assessment's, else every supported language. */
    public static List<String> effectiveLanguages(CodingProblem problem, List<String> templateLanguages) {
        List<String> source = problem != null && problem.getAllowedLanguages() != null && !problem.getAllowedLanguages().isEmpty()
                ? problem.getAllowedLanguages()
                : templateLanguages != null && !templateLanguages.isEmpty() ? templateLanguages : CodeLanguage.ids();
        return source.stream()
                .map(CodeLanguage::fromId)
                .flatMap(Optional::stream)
                .map(CodeLanguage::id)
                .distinct()
                .toList();
    }

    public static CodeLanguage requireAllowedLanguage(String languageId, CodingProblem problem, List<String> templateLanguages) {
        CodeLanguage language = CodeLanguage.fromId(languageId)
                .orElseThrow(() -> new IllegalArgumentException("Unsupported language: " + languageId));
        if (!effectiveLanguages(problem, templateLanguages).contains(language.id())) {
            throw new IllegalArgumentException(language.label() + " is not allowed for this question.");
        }
        return language;
    }

    static Limits limitsFor(CodingProblem problem, CodeLanguage language) {
        int baseMs = problem.getTimeLimitMs() != null && problem.getTimeLimitMs() > 0 ? problem.getTimeLimitMs() : DEFAULT_TIME_LIMIT_MS;
        int timeMs = (int) Math.min(MAX_RUN_MS, Math.round(baseMs * language.timeMultiplier()) + language.startupAllowanceMs());
        int memoryMb = problem.getMemoryLimitMb() != null && problem.getMemoryLimitMb() > 0 ? problem.getMemoryLimitMb() : DEFAULT_MEMORY_LIMIT_MB;
        memoryMb = Math.min(MAX_MEMORY_MB, Math.max(memoryMb, language.minMemoryMb()));
        int cpuMs = (int) Math.min(MAX_RUN_MS, Math.round(timeMs * language.cpuTimeFactor()));
        return new Limits(timeMs, cpuMs, memoryMb * 1024L * 1024L);
    }

    /** Line endings and trailing whitespace don't count; leading whitespace does. */
    static String normalize(String output) {
        if (output == null) {
            return "";
        }
        String[] lines = output.replace("\r\n", "\n").replace('\r', '\n').split("\n", -1);
        StringBuilder normalized = new StringBuilder();
        for (String line : lines) {
            normalized.append(line.stripTrailing()).append('\n');
        }
        return normalized.toString().stripTrailing();
    }

    static CodeVerdict overallVerdict(List<TestCaseRunResult> results) {
        if (results.isEmpty()) {
            return null;
        }
        return results.stream()
                .map(TestCaseRunResult::getVerdict)
                .filter(v -> v != CodeVerdict.ACCEPTED)
                .findFirst()
                .orElse(CodeVerdict.ACCEPTED);
    }

    // ============================================================
    // Running
    // ============================================================

    private List<TestCaseRunResult> runCases(CodeLanguage language, String code, Limits limits, List<CaseSpec> cases) {
        // The first case runs alone: code that doesn't compile fails every case identically, and the
        // others would only repeat the compiler's work.
        TestCaseRunResult first = runCase(language, code, limits, cases.get(0));
        List<TestCaseRunResult> results = new ArrayList<>(cases.size());
        results.add(first);
        if (first.getVerdict() == CodeVerdict.COMPILATION_ERROR) {
            for (CaseSpec spec : cases.subList(1, cases.size())) {
                results.add(spec.result(CodeVerdict.COMPILATION_ERROR, null, first.getErrorOutput(), null, null));
            }
            return results;
        }

        List<Future<TestCaseRunResult>> pending = new ArrayList<>();
        for (CaseSpec spec : cases.subList(1, cases.size())) {
            pending.add(executor.submit(() -> runCase(language, code, limits, spec)));
        }
        try {
            for (Future<TestCaseRunResult> future : pending) {
                results.add(await(future));
            }
        } catch (RuntimeException e) {
            pending.forEach(f -> f.cancel(true));
            throw e;
        }
        return results;
    }

    private TestCaseRunResult await(Future<TestCaseRunResult> future) {
        try {
            return future.get(properties.readTimeoutMs() + SLOT_WAIT_SECONDS * 1000, TimeUnit.MILLISECONDS);
        } catch (ExecutionException e) {
            if (e.getCause() instanceof RuntimeException runtime) {
                throw runtime;
            }
            throw new CodeExecutionUnavailableException("The code runner failed.");
        } catch (TimeoutException e) {
            throw new CodeExecutionUnavailableException("The code runner did not respond in time.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new CodeExecutionUnavailableException("Interrupted while running code.");
        }
    }

    private TestCaseRunResult runCase(CodeLanguage language, String code, Limits limits, CaseSpec spec) {
        acquireSlot();
        try {
            return judge(language, piston.execute(request(language, code, limits, spec.input())), limits, spec);
        } finally {
            slots.release();
        }
    }

    private void acquireSlot() {
        try {
            if (!slots.tryAcquire(SLOT_WAIT_SECONDS, TimeUnit.SECONDS)) {
                throw new CodeExecutionUnavailableException("The code runner is busy. Please try again in a moment.");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new CodeExecutionUnavailableException("Interrupted while waiting for the code runner.");
        }
    }

    Map<String, Object> request(CodeLanguage language, String code, Limits limits, String input) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("language", language.pistonLanguage());
        body.put("version", properties.versionFor(language));
        body.put("files", List.of(Map.of("name", language.fileName(), "content", code)));
        body.put("stdin", input != null ? input : "");
        body.put("compile_timeout", COMPILE_LIMIT_MS);
        body.put("compile_cpu_time", COMPILE_LIMIT_MS);
        body.put("run_timeout", limits.wallMs());
        body.put("run_cpu_time", limits.cpuMs());
        body.put("run_memory_limit", limits.memoryBytes());
        return body;
    }

    // ============================================================
    // Judging one Piston job
    // ============================================================

    static TestCaseRunResult judge(CodeLanguage language, PistonExecuteResponse response, Limits limits, CaseSpec spec) {
        PistonExecuteResponse.Stage compile = response.getCompile();
        if (compile != null && failed(compile)) {
            String error = "TO".equals(compile.getStatus())
                    ? "Compilation took longer than " + COMPILE_LIMIT_MS / 1000 + " seconds."
                    : firstNonBlank(withoutBuildNoise(compile.getStderr()), compile.getOutput(), compile.getMessage(), "Compilation failed.");
            return spec.result(CodeVerdict.COMPILATION_ERROR, null, error, null, null);
        }

        PistonExecuteResponse.Stage run = response.getRun();
        if (run == null) {
            return spec.result(CodeVerdict.INTERNAL_ERROR, null,
                    firstNonBlank(response.getMessage(), "The code runner returned no result."), null, null);
        }
        String stdout = run.getStdout() != null ? run.getStdout() : "";
        String stderr = run.getStderr() != null ? run.getStderr() : "";
        // Shown as the runtime, so wall time: CPU time adds up every JVM/V8 thread.
        Double time = run.getWallTime() != null ? run.getWallTime() : run.getCpuTime();
        Long timeMs = time != null ? Math.round(time) : null;
        Long memoryKb = run.getMemory() != null ? run.getMemory() / 1024 : null;
        String status = run.getStatus();

        CodeVerdict verdict;
        String error = stderr;
        if (isSourceCompileError(language, run, stdout, stderr)) {
            verdict = CodeVerdict.COMPILATION_ERROR;
        } else if ("TO".equals(status)) {
            verdict = CodeVerdict.TIME_LIMIT_EXCEEDED;
            error = firstNonBlank(stderr, "Stopped after " + limits.wallMs() + " ms.");
        } else if ("OL".equals(status) || "EL".equals(status)) {
            verdict = CodeVerdict.OUTPUT_LIMIT_EXCEEDED;
            error = firstNonBlank(stderr, "The program printed more output than allowed.");
        } else if ("XX".equals(status)) {
            verdict = CodeVerdict.INTERNAL_ERROR;
            error = firstNonBlank(run.getMessage(), "The sandbox failed to run this program.");
        } else if (outOfMemory(run, stderr, limits)) {
            verdict = CodeVerdict.MEMORY_LIMIT_EXCEEDED;
            error = firstNonBlank(stderr, "Used more than " + limits.memoryBytes() / (1024 * 1024) + " MB.");
        } else if (crashed(run)) {
            verdict = CodeVerdict.RUNTIME_ERROR;
            error = firstNonBlank(stderr, run.getMessage(),
                    run.getSignal() != null ? "Killed by " + run.getSignal() + "." : "Exited with code " + run.getCode() + ".");
        } else if (spec.expected() == null) {
            verdict = CodeVerdict.ACCEPTED; // custom input: it ran, there is nothing to compare
        } else {
            verdict = normalize(stdout).equals(normalize(spec.expected())) ? CodeVerdict.ACCEPTED : CodeVerdict.WRONG_ANSWER;
        }
        return spec.result(verdict, stdout, error.isBlank() ? null : error, timeMs, memoryKb);
    }

    /** Piston's gcc script runs chmod on a.out even when g++ failed; that line only confuses. */
    static String withoutBuildNoise(String compilerOutput) {
        if (compilerOutput == null) {
            return null;
        }
        return compilerOutput.lines()
                .filter(line -> !line.startsWith("chmod: cannot access 'a.out'"))
                .collect(Collectors.joining("\n"));
    }

    private static boolean failed(PistonExecuteResponse.Stage stage) {
        return (stage.getCode() != null && stage.getCode() != 0) || stage.getSignal() != null || stage.getStatus() != null;
    }

    private static boolean crashed(PistonExecuteResponse.Stage run) {
        return (run.getCode() != null && run.getCode() != 0) || run.getSignal() != null
                || "RE".equals(run.getStatus()) || "SG".equals(run.getStatus());
    }

    private static boolean outOfMemory(PistonExecuteResponse.Stage run, String stderr, Limits limits) {
        if (!crashed(run)) {
            return false;
        }
        boolean atLimit = run.getMemory() != null && run.getMemory() >= limits.memoryBytes() * 0.95;
        return atLimit || stderr.contains("java.lang.OutOfMemoryError") || stderr.contains("MemoryError")
                || stderr.contains("std::bad_alloc") || stderr.contains("JavaScript heap out of memory");
    }

    /**
     * Compile errors of the languages without a separate compile stage. Java's single-file launcher
     * prints "error: compilation failed"; Python and JavaScript syntax errors happen before any
     * output. (A SyntaxError thrown later, e.g. by JSON.parse, is a runtime error.)
     */
    private static boolean isSourceCompileError(CodeLanguage language, PistonExecuteResponse.Stage run, String stdout, String stderr) {
        if (!crashed(run)) {
            return false;
        }
        return switch (language) {
            case JAVA -> stderr.contains("error: compilation failed");
            case PYTHON -> stdout.isBlank()
                    && (stderr.contains("SyntaxError:") || stderr.contains("IndentationError:") || stderr.contains("TabError:"));
            case JAVASCRIPT -> stdout.isBlank() && stderr.contains("SyntaxError:") && !stderr.contains("JSON.parse");
            case CPP -> false; // compiled in its own stage
        };
    }

    private static String compileOutput(List<TestCaseRunResult> results) {
        return results.stream()
                .filter(r -> r.getVerdict() == CodeVerdict.COMPILATION_ERROR)
                .map(TestCaseRunResult::getErrorOutput)
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
    }

    private static List<TestCase> testCases(CodingProblem problem) {
        return problem != null && problem.getTestCases() != null ? problem.getTestCases() : List.of();
    }

    private static CodeEvaluation incomplete(String languageId, String code) {
        return CodeEvaluation.builder()
                .language(languageId)
                .codeHash(codeHash(languageId, code))
                .evaluatedAt(Instant.now())
                .complete(false)
                .build();
    }

    static String truncate(String text) {
        if (text == null || text.length() <= MAX_KEPT_CHARS) {
            return text;
        }
        return text.substring(0, MAX_KEPT_CHARS) + "\n… (" + (text.length() - MAX_KEPT_CHARS) + " more characters)";
    }

    private static String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value;
            }
        }
        return "";
    }
}
