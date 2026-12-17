package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/**
 * Embedded within an AssessmentSection. Exactly one of `codingProblem` / `sqlProblem` / `options`
 * is populated, selected by `type`:
 *  - CODING and DEBUGGING both use `codingProblem` (a debugging question is a coding question
 *    whose starter code contains a deliberate bug — no separate entity needed for that).
 *  - SQL uses `sqlProblem`.
 *  - SINGLE_CHOICE / MULTIPLE_SELECT use `options`.
 *  - DESCRIPTIVE uses neither — free-text response, graded manually against `gradingGuidance`.
 */
@Data
@Builder
public class AssessmentQuestion {
    private String questionId;
    private QuestionType type;
    private int order;

    private String title;
    /** The question text shown to the candidate — for CODING/SQL this is a short summary; the
     * full problem statement lives on codingProblem/sqlProblem. For MCQ/DESCRIPTIVE this IS the
     * question. */
    private String description;

    private double marks;
    private double negativeMarks;
    private QuestionDifficulty difficulty;
    @Builder.Default
    private List<String> tags = new ArrayList<>();

    private CodingProblem codingProblem;
    private SqlProblem sqlProblem;
    @Builder.Default
    private List<QuestionOption> options = new ArrayList<>();

    /** DESCRIPTIVE only — shown to the recruiter during manual review, never to the candidate. */
    private String gradingGuidance;
}
