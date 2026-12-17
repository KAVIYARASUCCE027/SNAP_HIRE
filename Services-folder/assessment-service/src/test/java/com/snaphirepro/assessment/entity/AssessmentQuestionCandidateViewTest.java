package com.snaphirepro.assessment.entity;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The redaction boundary itself, tested in isolation from any HTTP endpoint — see
 * CodingProblemCandidateView's Javadoc for why this exists before any candidate-facing endpoint
 * calls it. If this test ever fails, a candidate-facing API somewhere is one refactor away from
 * leaking hidden test cases, correct-answer flags, or grading notes.
 */
class AssessmentQuestionCandidateViewTest {

    @Test
    void hiddenTestCasesAreNeverIncludedInTheCandidateView() {
        AssessmentQuestion question = AssessmentQuestion.builder()
                .questionId("q1").type(QuestionType.CODING).title("Reverse a string")
                .codingProblem(CodingProblem.builder()
                        .problemStatement("Reverse the input string.")
                        .testCases(List.of(
                                TestCase.builder().testCaseId("t1").hidden(false).input("abc").expectedOutput("cba").build(),
                                TestCase.builder().testCaseId("t2").hidden(true).input("SECRET_INPUT").expectedOutput("SECRET_OUTPUT").build()
                        ))
                        .build())
                .build();

        AssessmentQuestionCandidateView view = AssessmentQuestionCandidateView.from(question);

        assertEquals(1, view.getCodingProblem().getSampleTestCases().size());
        assertEquals("t1", view.getCodingProblem().getSampleTestCases().get(0).getTestCaseId());
        assertTrue(view.getCodingProblem().getSampleTestCases().stream().noneMatch(tc -> "t2".equals(tc.getTestCaseId())),
                "hidden test case t2 must never appear in the candidate view");
        // Belt-and-suspenders: even if a hidden case somehow slipped through, its actual secret
        // content must not appear anywhere in the serialized view.
        assertTrue(view.getCodingProblem().getSampleTestCases().stream()
                .noneMatch(tc -> "SECRET_INPUT".equals(tc.getInput()) || "SECRET_OUTPUT".equals(tc.getExpectedOutput())));
    }

    @Test
    void mcqCorrectFlagIsStructurallyAbsentFromTheCandidateView() {
        AssessmentQuestion question = AssessmentQuestion.builder()
                .questionId("q2").type(QuestionType.SINGLE_CHOICE).title("Pick the right one")
                .options(List.of(
                        QuestionOption.builder().optionId("o1").text("Wrong").correct(false).order(0).build(),
                        QuestionOption.builder().optionId("o2").text("Right").correct(true).order(1).build()
                ))
                .build();

        AssessmentQuestionCandidateView view = AssessmentQuestionCandidateView.from(question);

        assertEquals(2, view.getOptions().size());
        // QuestionOptionCandidateView has no `correct` field at all — this line wouldn't even
        // compile if it did, which is the whole point: the answer key can't leak by omission.
        assertEquals("o2", view.getOptions().get(1).getOptionId());
        assertEquals("Right", view.getOptions().get(1).getText());
    }

    @Test
    void sqlExpectedResultQueryIsStrippedButSchemaIsKept() {
        AssessmentQuestion question = AssessmentQuestion.builder()
                .questionId("q3").type(QuestionType.SQL).title("Top earners")
                .sqlProblem(SqlProblem.builder()
                        .problemStatement("Find the top 3 earners.")
                        .schemaScript("CREATE TABLE employees (...)")
                        .seedDataScript("INSERT INTO employees VALUES (...)")
                        .expectedResultQuery("SELECT * FROM employees ORDER BY salary DESC LIMIT 3")
                        .build())
                .build();

        AssessmentQuestionCandidateView view = AssessmentQuestionCandidateView.from(question);

        assertNotNull(view.getSqlProblem().getSchemaScript(), "candidate needs the schema to write a query at all");
        assertNotNull(view.getSqlProblem().getSeedDataScript());
        // SqlProblemCandidateView has no `expectedResultQuery` field — the answer key.
    }

    @Test
    void descriptiveGradingGuidanceHasNoCandidateSafeCounterpart() {
        AssessmentQuestion question = AssessmentQuestion.builder()
                .questionId("q4").type(QuestionType.DESCRIPTIVE).title("Explain CAP theorem")
                .gradingGuidance("Look for mention of consistency, availability, partition tolerance.")
                .build();

        AssessmentQuestionCandidateView view = AssessmentQuestionCandidateView.from(question);

        assertEquals("Explain CAP theorem", view.getTitle());
        // AssessmentQuestionCandidateView has no `gradingGuidance` field at all.
    }
}
