package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.dto.CodeRunRequest;
import com.snaphirepro.assessment.dto.CodeRunResponse;
import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.AssessmentQuestion;
import com.snaphirepro.assessment.entity.AssessmentSection;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.AttemptStatus;
import com.snaphirepro.assessment.entity.CandidateAnswer;
import com.snaphirepro.assessment.entity.CodeEvaluation;
import com.snaphirepro.assessment.entity.TestCaseRunResult;
import com.snaphirepro.assessment.exception.InvalidAssessmentStateException;
import com.snaphirepro.assessment.exception.ResourceNotFoundException;
import com.snaphirepro.assessment.repository.AssessmentTemplateRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The candidate's "Run" and "Submit" for a coding/debugging question, while the attempt is active.
 *
 * Run executes the sample cases (and any custom input) and stores nothing. Submit saves the code
 * as the question's answer, judges it against every case, hidden ones included, and stores that
 * evaluation; the latest one counts as long as the code isn't changed afterwards (when the attempt
 * ends, changed or never-submitted code is judged again, so the final code is what's scored).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CodeSubmissionService {

    private final AssessmentAttemptService attemptService;
    private final AssessmentTemplateRepository templateRepository;
    private final CodeExecutionService codeExecutionService;
    private final MongoTemplate mongoTemplate;

    private record Context(AssessmentQuestion question, CodeLanguage language) {
    }

    public CodeRunResponse run(String attemptId, String candidateId, String questionId, CodeRunRequest request) {
        Context context = activeContext(attemptId, candidateId, questionId, request, request.getCustomInput());
        CodeExecutionService.RunResult result = codeExecutionService.runSamples(
                context.question().getCodingProblem(), context.language(), request.getCode(), request.getCustomInput());
        return CodeRunResponse.builder()
                .questionId(questionId)
                .language(context.language().id())
                .verdict(result.verdict())
                .passedCount((int) result.results().stream().filter(TestCaseRunResult::isPassed).count())
                .totalCount(result.results().size())
                .compileOutput(result.compileOutput())
                .results(result.results())
                .customResult(result.custom())
                .complete(true)
                .build();
    }

    public CodeRunResponse submit(String attemptId, String candidateId, String questionId, CodeRunRequest request) {
        Context context = activeContext(attemptId, candidateId, questionId, request, null);
        Instant now = Instant.now();

        // Saved first: from here on this code is the answer, however long judging takes.
        CandidateAnswer answer = CandidateAnswer.builder()
                .code(request.getCode())
                .language(context.language().id())
                .savedAt(now)
                .build();
        if (!updateActive(attemptId, candidateId, now, new Update().set("answers." + questionId, answer).set("updatedAt", now))) {
            throw new InvalidAssessmentStateException("Time is up — this attempt is no longer accepting answers.");
        }

        CodeEvaluation evaluation = codeExecutionService.evaluate(context.question().getCodingProblem(), context.language(), request.getCode());
        Instant judgedAt = Instant.now();
        if (!updateActive(attemptId, candidateId, judgedAt,
                new Update().set("codeEvaluations." + questionId, evaluation).set("updatedAt", judgedAt))) {
            // The attempt ended while this was judged; its final scoring judged the same code itself.
            log.info("Attempt {} ended while question {} was being judged", attemptId, questionId);
        }
        return CodeRunResponse.forCandidate(questionId, evaluation, true);
    }

    /**
     * The status and deadline are part of the filter, so a write racing a submission or the
     * deadline is rejected by MongoDB itself (the same rule as saving an answer).
     */
    private boolean updateActive(String attemptId, String candidateId, Instant now, Update update) {
        return mongoTemplate.updateFirst(
                Query.query(Criteria.where("attemptId").is(attemptId)
                        .and("candidateId").is(candidateId)
                        .and("status").is(AttemptStatus.ACTIVE)
                        .and("scheduledDeadline").gt(now)),
                update,
                AssessmentAttempt.class).getMatchedCount() > 0;
    }

    private Context activeContext(String attemptId, String candidateId, String questionId, CodeRunRequest request, String customInput) {
        AssessmentAttempt attempt = attemptService.refreshIfExpired(attemptService.getOwnedAttempt(attemptId, candidateId));
        if (attempt.getStatus() != AttemptStatus.ACTIVE) {
            throw new InvalidAssessmentStateException("This attempt is no longer accepting answers.");
        }
        if (attempt.getQuestionOrder() == null || !attempt.getQuestionOrder().contains(questionId)) {
            throw new ResourceNotFoundException("Question not found in this assessment: " + questionId);
        }
        AssessmentTemplate template = templateRepository.findByTemplateId(attempt.getTemplateId())
                .orElseThrow(() -> new ResourceNotFoundException("Assessment template not found: " + attempt.getTemplateId()));
        AssessmentQuestion question = findQuestion(template, questionId);
        if (!CodeExecutionService.isJudged(question)) {
            throw new IllegalArgumentException("Only coding and debugging questions can be run.");
        }
        codeExecutionService.checkSizes(request.getCode(), customInput);
        CodeLanguage language = CodeExecutionService.requireAllowedLanguage(
                request.getLanguage(), question.getCodingProblem(), template.getAllowedLanguages());
        return new Context(question, language);
    }

    private static AssessmentQuestion findQuestion(AssessmentTemplate template, String questionId) {
        for (AssessmentSection section : template.getSections()) {
            for (AssessmentQuestion question : section.getQuestions()) {
                if (question.getQuestionId().equals(questionId)) {
                    return question;
                }
            }
        }
        throw new ResourceNotFoundException("Question not found in this assessment: " + questionId);
    }

    /** For the workspace: each question's latest submission, as the candidate may see it. */
    public static Map<String, CodeRunResponse> submissionsForCandidate(AssessmentAttempt attempt) {
        Map<String, CodeRunResponse> submissions = new HashMap<>();
        if (attempt.getCodeEvaluations() == null) {
            return submissions;
        }
        attempt.getCodeEvaluations().forEach((questionId, evaluation) -> {
            CandidateAnswer answer = attempt.getAnswers() != null ? attempt.getAnswers().get(questionId) : null;
            submissions.put(questionId, CodeRunResponse.forCandidate(questionId, evaluation,
                    CodeExecutionService.judgesAnswer(evaluation, answer)));
        });
        return submissions;
    }
}
