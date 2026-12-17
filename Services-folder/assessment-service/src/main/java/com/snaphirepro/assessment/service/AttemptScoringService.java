package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.entity.AssessmentQuestion;
import com.snaphirepro.assessment.entity.AssessmentSection;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.CandidateAnswer;
import com.snaphirepro.assessment.entity.CodeEvaluation;
import com.snaphirepro.assessment.entity.QuestionOption;
import com.snaphirepro.assessment.entity.QuestionOutcome;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Deterministic scoring at submission time.
 *
 * - Single choice / multiple select: multiple-select is all-or-nothing (the selected set must
 *   equal the correct set exactly); a wrong answer costs the question's negativeMarks.
 * - Coding / debugging: judged against every test case by CodeExecutionService. All cases passing
 *   earns full marks; with partial credit on, passing some earns the passed cases' share (their
 *   test case marks, or an equal share each when none has marks). There are no negative marks
 *   for code. An answer the runner could not judge is PENDING_REVIEW rather than a guessed 0.
 * - SQL and descriptive: PENDING_REVIEW, graded by the recruiter.
 *
 * An unanswered question earns nothing and costs nothing. The overall auto score is floored at zero.
 */
@Component
public class AttemptScoringService {

    public record QuestionResult(QuestionOutcome outcome, Double awardedMarks) {
    }

    public record ScoreSummary(double autoScore, double autoGradableMarks, double totalMarks,
                               int pendingManualReviewCount, int answeredCount, Map<String, QuestionResult> results) {
    }

    public ScoreSummary score(AssessmentTemplate template, Map<String, CandidateAnswer> answers) {
        return score(template, answers, Map.of());
    }

    public ScoreSummary score(AssessmentTemplate template, Map<String, CandidateAnswer> answers,
                              Map<String, CodeEvaluation> codeEvaluations) {
        Map<String, CandidateAnswer> safeAnswers = answers != null ? answers : Map.of();
        Map<String, CodeEvaluation> safeEvaluations = codeEvaluations != null ? codeEvaluations : Map.of();
        Map<String, QuestionResult> results = new HashMap<>();
        double awarded = 0;
        double gradable = 0;
        int pending = 0;
        int answered = 0;

        for (AssessmentSection section : template.getSections()) {
            for (AssessmentQuestion question : section.getQuestions()) {
                CandidateAnswer answer = safeAnswers.get(question.getQuestionId());
                QuestionResult result = evaluate(question, answer, safeEvaluations.get(question.getQuestionId()));
                results.put(question.getQuestionId(), result);

                if (answer != null && answer.isAnswered(question.getType())) {
                    answered++;
                }
                if (result.outcome() == QuestionOutcome.PENDING_REVIEW) {
                    pending++;
                } else if (isAutoGradable(question)) {
                    gradable += question.getMarks();
                    awarded += result.awardedMarks();
                }
            }
        }

        return new ScoreSummary(Math.max(0, awarded), gradable, template.totalMarks(), pending, answered, results);
    }

    public QuestionResult evaluate(AssessmentQuestion question, CandidateAnswer answer) {
        return evaluate(question, answer, null);
    }

    public QuestionResult evaluate(AssessmentQuestion question, CandidateAnswer answer, CodeEvaluation codeEvaluation) {
        boolean answered = answer != null && answer.isAnswered(question.getType());

        if (!isAutoGradable(question)) {
            return answered ? new QuestionResult(QuestionOutcome.PENDING_REVIEW, null) : new QuestionResult(QuestionOutcome.UNANSWERED, 0.0);
        }
        if (!answered) {
            return new QuestionResult(QuestionOutcome.UNANSWERED, 0.0);
        }
        if (CodeExecutionService.isJudged(question)) {
            return evaluateCode(question, answer, codeEvaluation);
        }

        Set<String> correct = question.getOptions().stream()
                .filter(QuestionOption::isCorrect)
                .map(QuestionOption::getOptionId)
                .collect(Collectors.toSet());
        Set<String> selected = new HashSet<>(answer.getSelectedOptionIds());

        return correct.equals(selected)
                ? new QuestionResult(QuestionOutcome.CORRECT, question.getMarks())
                : new QuestionResult(QuestionOutcome.INCORRECT, -Math.abs(question.getNegativeMarks()));
    }

    private QuestionResult evaluateCode(AssessmentQuestion question, CandidateAnswer answer, CodeEvaluation evaluation) {
        // Only a complete judgement of exactly the saved code counts; anything else waits for a
        // re-judge (at submission) or the recruiter.
        if (evaluation == null || !evaluation.isComplete() || !CodeExecutionService.judgesAnswer(evaluation, answer)) {
            return new QuestionResult(QuestionOutcome.PENDING_REVIEW, null);
        }
        if (evaluation.allPassed()) {
            return new QuestionResult(QuestionOutcome.CORRECT, question.getMarks());
        }
        boolean partialCredit = question.getCodingProblem().isPartialScoringEnabled();
        double share = evaluation.getTotalWeight() > 0 ? evaluation.getPassedWeight() / evaluation.getTotalWeight() : 0;
        double marks = partialCredit ? Math.round(question.getMarks() * share * 100) / 100.0 : 0;
        return marks > 0
                ? new QuestionResult(QuestionOutcome.PARTIALLY_CORRECT, marks)
                : new QuestionResult(QuestionOutcome.INCORRECT, 0.0);
    }

    /** By type. A coding/debugging answer the runner could not judge is still PENDING_REVIEW. */
    public static boolean isAutoGradable(AssessmentQuestion question) {
        return switch (question.getType()) {
            case SINGLE_CHOICE, MULTIPLE_SELECT -> true;
            case CODING, DEBUGGING -> question.getCodingProblem() != null;
            case SQL, DESCRIPTIVE -> false;
        };
    }
}
