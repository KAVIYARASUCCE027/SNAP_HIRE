import type { AssessmentQuestion, CodingProblem, SqlProblem, TestCase, QuestionOption } from '../api/assessmentService';

/**
 * ⚠️ PRESENTATION-ONLY REDACTION — THIS IS NOT A SECURITY BOUNDARY. ⚠️
 *
 * Everything in this file exists solely to render the recruiter's own "Preview as Candidate"
 * screen (AssessmentPreview.tsx) so a recruiter can sanity-check what a question will look like
 * without hidden test cases, answer keys, or grading notes visually present. It runs entirely in
 * the recruiter's own already-authenticated browser, operating on data the recruiter's browser
 * already legitimately received in full from GET /assessments/templates/{id} (a recruiter-only,
 * ownership-checked endpoint). Nothing here restricts what data reaches the client — the full,
 * unredacted AssessmentQuestion (hidden test cases, `correct` flags, `expectedResultQuery`,
 * `gradingGuidance`, everything) is already sitting in the recruiter's page state before this
 * code ever runs. Any candidate with browser devtools open could read it directly. That is fine
 * for a recruiter's own preview of their own template, and would NOT be fine for an actual
 * candidate-facing page.
 *
 * DO NOT import this file, or reuse this redaction logic, from any future candidate-facing route
 * (the assessment attempt/workspace UI planned for a later phase). A real candidate attempt MUST
 * fetch its question data from a dedicated, backend-authored candidate endpoint that constructs
 * its response DTOs server-side using structurally-absent fields — mirroring
 * AssessmentQuestionCandidateView / CodingProblemCandidateView / SqlProblemCandidateView /
 * QuestionOptionCandidateView / TestCaseCandidateView already implemented in assessment-service's
 * Java codebase — so that hidden test cases, answer keys, and grading notes never serialize into
 * the HTTP response in the first place. A frontend-only filter like this one cannot provide that
 * guarantee: it filters an object already held in memory, which is exactly what a real candidate's
 * browser must never receive to begin with. When that endpoint exists, the candidate workspace
 * should call it directly and this file's redaction logic becomes unnecessary for that use case
 * (it may still be kept for the recruiter preview screen, or deleted in favor of previewing via
 * the same real candidate endpoint against a synthetic/preview attempt — either is a reasonable
 * choice at that point, but "reuse this file's functions for the candidate workspace" is not).
 */

export interface TestCaseCandidateView {
  testCaseId: string;
  input?: string;
  expectedOutput?: string;
  explanation?: string;
}

export interface CodingProblemCandidateView {
  problemStatement?: string;
  inputFormat?: string;
  outputFormat?: string;
  constraints?: string;
  examples: CodingProblem['examples'];
  explanation?: string;
  difficulty?: CodingProblem['difficulty'];
  tags: string[];
  executionMode?: CodingProblem['executionMode'];
  starterCode: Record<string, string>;
  allowedLanguages: string[];
  sampleTestCases: TestCaseCandidateView[];
  timeLimitMs?: number;
  memoryLimitMb?: number;
}

export interface SqlProblemCandidateView {
  problemStatement?: string;
  schemaScript?: string;
  seedDataScript?: string;
  timeLimitMs?: number;
}

export interface QuestionOptionCandidateView {
  optionId: string;
  text: string;
  order: number;
}

export interface AssessmentQuestionCandidateView {
  questionId: string;
  type: AssessmentQuestion['type'];
  order: number;
  title: string;
  description?: string;
  marks: number;
  negativeMarks: number;
  difficulty?: AssessmentQuestion['difficulty'];
  tags: string[];
  codingProblem?: CodingProblemCandidateView;
  sqlProblem?: SqlProblemCandidateView;
  options: QuestionOptionCandidateView[];
  // Deliberately no `gradingGuidance` — recruiter-only, has no candidate-safe counterpart.
}

const redactTestCase = (tc: TestCase): TestCaseCandidateView => ({
  testCaseId: tc.testCaseId,
  input: tc.input,
  expectedOutput: tc.expectedOutput,
  explanation: tc.explanation,
  // No `marks`, no `hidden` — internal scoring weight, never shown to a candidate.
});

const redactCodingProblem = (cp?: CodingProblem): CodingProblemCandidateView | undefined => {
  if (!cp) return undefined;
  return {
    problemStatement: cp.problemStatement,
    inputFormat: cp.inputFormat,
    outputFormat: cp.outputFormat,
    constraints: cp.constraints,
    examples: cp.examples,
    explanation: cp.explanation,
    difficulty: cp.difficulty,
    tags: cp.tags,
    executionMode: cp.executionMode,
    starterCode: cp.starterCode,
    allowedLanguages: cp.allowedLanguages,
    sampleTestCases: cp.testCases.filter(tc => !tc.hidden).map(redactTestCase),
    timeLimitMs: cp.timeLimitMs,
    memoryLimitMb: cp.memoryLimitMb,
    // No `partialScoringEnabled` — internal evaluator configuration.
  };
};

const redactSqlProblem = (sp?: SqlProblem): SqlProblemCandidateView | undefined => {
  if (!sp) return undefined;
  return {
    problemStatement: sp.problemStatement,
    schemaScript: sp.schemaScript,
    seedDataScript: sp.seedDataScript,
    timeLimitMs: sp.timeLimitMs,
    // No `expectedResultQuery` — the reference/answer query.
  };
};

const redactOption = (opt: QuestionOption): QuestionOptionCandidateView => ({
  optionId: opt.optionId,
  text: opt.text,
  order: opt.order,
  // No `correct` — the answer key.
});

/** Recruiter-preview-only — see the file-level warning above before using this anywhere else. */
export const toCandidateSafeQuestion = (q: AssessmentQuestion): AssessmentQuestionCandidateView => ({
  questionId: q.questionId,
  type: q.type,
  order: q.order,
  title: q.title,
  description: q.description,
  marks: q.marks,
  negativeMarks: q.negativeMarks,
  difficulty: q.difficulty,
  tags: q.tags,
  codingProblem: redactCodingProblem(q.codingProblem),
  sqlProblem: redactSqlProblem(q.sqlProblem),
  options: q.options.map(redactOption),
});
