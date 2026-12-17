package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.entity.AssessmentQuestion;
import com.snaphirepro.assessment.entity.AssessmentSection;
import com.snaphirepro.assessment.entity.AssessmentTemplate;
import com.snaphirepro.assessment.entity.CandidateAnswer;
import com.snaphirepro.assessment.entity.CodeEvaluation;
import com.snaphirepro.assessment.entity.CodeVerdict;
import com.snaphirepro.assessment.entity.CodingProblem;
import com.snaphirepro.assessment.entity.QuestionOption;
import com.snaphirepro.assessment.entity.QuestionOutcome;
import com.snaphirepro.assessment.entity.QuestionType;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class AttemptScoringServiceTest {

    private final AttemptScoringService scoring = new AttemptScoringService();

    private static QuestionOption option(String id, boolean correct) {
        return QuestionOption.builder().optionId(id).text(id).correct(correct).build();
    }

    private static AssessmentQuestion mcq(String id, QuestionType type, double marks, double negative, QuestionOption... options) {
        return AssessmentQuestion.builder().questionId(id).type(type).title(id).marks(marks).negativeMarks(negative)
                .options(new ArrayList<>(List.of(options))).build();
    }

    private static AssessmentTemplate template(AssessmentQuestion... questions) {
        return AssessmentTemplate.builder().templateId("t1")
                .sections(new ArrayList<>(List.of(AssessmentSection.builder().sectionId("s1").title("S").questions(new ArrayList<>(List.of(questions))).build())))
                .build();
    }

    private static CandidateAnswer choose(String... optionIds) {
        return CandidateAnswer.builder().selectedOptionIds(new ArrayList<>(List.of(optionIds))).build();
    }

    @Test
    void singleChoiceAwardsMarksOnlyForTheCorrectOption() {
        AssessmentQuestion q = mcq("q1", QuestionType.SINGLE_CHOICE, 4, 1, option("a", true), option("b", false));

        assertEquals(QuestionOutcome.CORRECT, scoring.evaluate(q, choose("a")).outcome());
        assertEquals(4.0, scoring.evaluate(q, choose("a")).awardedMarks());
        assertEquals(-1.0, scoring.evaluate(q, choose("b")).awardedMarks());
        assertEquals(QuestionOutcome.UNANSWERED, scoring.evaluate(q, null).outcome());
    }

    @Test
    void multipleSelectIsAllOrNothing() {
        AssessmentQuestion q = mcq("q1", QuestionType.MULTIPLE_SELECT, 5, 0, option("a", true), option("b", true), option("c", false));

        assertEquals(QuestionOutcome.CORRECT, scoring.evaluate(q, choose("b", "a")).outcome());
        assertEquals(QuestionOutcome.INCORRECT, scoring.evaluate(q, choose("a")).outcome());
        assertEquals(QuestionOutcome.INCORRECT, scoring.evaluate(q, choose("a", "b", "c")).outcome());
    }

    @Test
    void codingAndDescriptiveAnswersAreLeftForManualReview() {
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("c1").type(QuestionType.CODING).marks(10).build();
        AssessmentQuestion essay = AssessmentQuestion.builder().questionId("d1").type(QuestionType.DESCRIPTIVE).marks(10).build();

        assertEquals(QuestionOutcome.PENDING_REVIEW, scoring.evaluate(coding, CandidateAnswer.builder().code("print(1)").build()).outcome());
        assertNull(scoring.evaluate(coding, CandidateAnswer.builder().code("print(1)").build()).awardedMarks());
        assertEquals(QuestionOutcome.UNANSWERED, scoring.evaluate(essay, CandidateAnswer.builder().textAnswer("   ").build()).outcome());
    }

    @Test
    void summaryCountsOnlyObjectiveMarksAndNeverGoesNegative() {
        AssessmentQuestion wrong = mcq("q1", QuestionType.SINGLE_CHOICE, 2, 3, option("a", true), option("b", false));
        AssessmentQuestion coding = AssessmentQuestion.builder().questionId("c1").type(QuestionType.CODING).marks(10).build();

        AttemptScoringService.ScoreSummary summary = scoring.score(template(wrong, coding), Map.of(
                "q1", choose("b"),
                "c1", CandidateAnswer.builder().code("x = 1").build()));

        assertEquals(0.0, summary.autoScore());
        assertEquals(2.0, summary.autoGradableMarks());
        assertEquals(12.0, summary.totalMarks());
        assertEquals(1, summary.pendingManualReviewCount());
        assertEquals(2, summary.answeredCount());
    }

    // ---- judged code ------------------------------------------------------------------------------

    private static AssessmentQuestion judgedCoding(String id, double marks, boolean partialCredit) {
        return AssessmentQuestion.builder().questionId(id).type(QuestionType.CODING).title(id).marks(marks)
                .codingProblem(CodingProblem.builder().partialScoringEnabled(partialCredit).build()).build();
    }

    private static final CandidateAnswer CODE = CandidateAnswer.builder().language("python").code("print(42)").build();

    private static CodeEvaluation judged(int passed, int total, double passedWeight, double totalWeight) {
        return CodeEvaluation.builder().language("python").codeHash(CodeExecutionService.codeHash("python", "print(42)"))
                .verdict(passed == total ? CodeVerdict.ACCEPTED : CodeVerdict.WRONG_ANSWER)
                .passedCount(passed).totalCount(total).passedWeight(passedWeight).totalWeight(totalWeight).complete(true).build();
    }

    @Test
    void codePassingEveryCaseEarnsFullMarks() {
        AttemptScoringService.QuestionResult result = scoring.evaluate(judgedCoding("c1", 10, false), CODE, judged(4, 4, 4, 4));

        assertEquals(QuestionOutcome.CORRECT, result.outcome());
        assertEquals(10.0, result.awardedMarks());
    }

    @Test
    void partialCreditIsThePassedCasesShareOfTheMarks() {
        AttemptScoringService.QuestionResult result = scoring.evaluate(judgedCoding("c1", 10, true), CODE, judged(2, 3, 3, 9));

        assertEquals(QuestionOutcome.PARTIALLY_CORRECT, result.outcome());
        assertEquals(3.33, result.awardedMarks());
    }

    @Test
    void withoutPartialCreditAnyFailingCaseEarnsNothing() {
        AttemptScoringService.QuestionResult result = scoring.evaluate(judgedCoding("c1", 10, false), CODE, judged(3, 4, 3, 4));

        assertEquals(QuestionOutcome.INCORRECT, result.outcome());
        assertEquals(0.0, result.awardedMarks());
    }

    @Test
    void anEvaluationOfOtherCodeOrAnIncompleteOneIsLeftForReview() {
        AssessmentQuestion question = judgedCoding("c1", 10, true);
        CandidateAnswer edited = CandidateAnswer.builder().language("python").code("print(43)").build();
        CodeEvaluation incomplete = CodeEvaluation.builder().language("python")
                .codeHash(CodeExecutionService.codeHash("python", "print(42)")).complete(false).build();

        assertEquals(QuestionOutcome.PENDING_REVIEW, scoring.evaluate(question, edited, judged(4, 4, 4, 4)).outcome());
        assertEquals(QuestionOutcome.PENDING_REVIEW, scoring.evaluate(question, CODE, incomplete).outcome());
        assertEquals(QuestionOutcome.PENDING_REVIEW, scoring.evaluate(question, CODE, null).outcome());
        assertEquals(QuestionOutcome.UNANSWERED, scoring.evaluate(question, null, judged(4, 4, 4, 4)).outcome());
    }

    @Test
    void summaryIncludesJudgedCodeAndUnansweredCodeCountsAsGradable() {
        AssessmentQuestion mcq = mcq("q1", QuestionType.SINGLE_CHOICE, 2, 0, option("a", true), option("b", false));
        AssessmentQuestion solved = judgedCoding("c1", 10, true);
        AssessmentQuestion skipped = judgedCoding("c2", 5, true);

        AttemptScoringService.ScoreSummary summary = scoring.score(template(mcq, solved, skipped),
                Map.of("q1", choose("a"), "c1", CODE), Map.of("c1", judged(1, 2, 1, 2)));

        assertEquals(7.0, summary.autoScore());
        assertEquals(17.0, summary.autoGradableMarks());
        assertEquals(0, summary.pendingManualReviewCount());
        assertEquals(QuestionOutcome.PARTIALLY_CORRECT, summary.results().get("c1").outcome());
        assertEquals(QuestionOutcome.UNANSWERED, summary.results().get("c2").outcome());
    }
}
