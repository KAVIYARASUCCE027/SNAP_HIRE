package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

import java.util.List;
import java.util.stream.Collectors;

/**
 * The complete candidate-safe projection of one AssessmentQuestion — the type every future
 * candidate-facing endpoint (Phase 6+ verification/workspace APIs) should return, so hidden test
 * cases, correct-option flags, and DESCRIPTIVE grading guidance are structurally impossible to
 * leak: none of those fields exist anywhere on this type, not just omitted by convention.
 */
@Data
@Builder
public class AssessmentQuestionCandidateView {
    private String questionId;
    private QuestionType type;
    private int order;
    private String title;
    private String description;
    private double marks;
    private double negativeMarks;
    private QuestionDifficulty difficulty;
    private List<String> tags;

    private CodingProblemCandidateView codingProblem;
    private SqlProblemCandidateView sqlProblem;
    private List<QuestionOptionCandidateView> options;
    // Deliberately no `gradingGuidance` field — DESCRIPTIVE questions' grading notes are
    // recruiter-only and have no candidate-safe counterpart at all.

    public static AssessmentQuestionCandidateView from(AssessmentQuestion question) {
        return AssessmentQuestionCandidateView.builder()
                .questionId(question.getQuestionId())
                .type(question.getType())
                .order(question.getOrder())
                .title(question.getTitle())
                .description(question.getDescription())
                .marks(question.getMarks())
                .negativeMarks(question.getNegativeMarks())
                .difficulty(question.getDifficulty())
                .tags(question.getTags())
                .codingProblem(CodingProblemCandidateView.from(question.getCodingProblem()))
                .sqlProblem(SqlProblemCandidateView.from(question.getSqlProblem()))
                .options(question.getOptions() == null ? List.of() : question.getOptions().stream()
                        .map(QuestionOptionCandidateView::from)
                        .collect(Collectors.toList()))
                .build();
    }
}
