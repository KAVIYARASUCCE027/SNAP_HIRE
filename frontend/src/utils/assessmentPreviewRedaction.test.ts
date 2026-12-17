import { describe, it, expect } from 'vitest';
import { toCandidateSafeQuestion } from './assessmentPreviewRedaction';
import type { AssessmentQuestion } from '../api/assessmentService';

/** Frontend counterpart to the backend's AssessmentQuestionCandidateViewTest — same property,
 * tested on the client-side, presentation-only mirror used by the recruiter preview page (see
 * assessmentPreviewRedaction.ts's file-level warning for why this duplicate exists, why it is not
 * a security boundary, and when it should go away). */
describe('toCandidateSafeQuestion', () => {
  it('never includes hidden test cases', () => {
    const question: AssessmentQuestion = {
      questionId: 'q1', type: 'CODING', order: 0, title: 'Reverse a string', marks: 10, negativeMarks: 0,
      tags: [], options: [],
      codingProblem: {
        examples: [], tags: [], starterCode: {}, allowedLanguages: [], partialScoringEnabled: false,
        testCases: [
          { testCaseId: 't1', hidden: false, input: 'abc', expectedOutput: 'cba', marks: 1 },
          { testCaseId: 't2', hidden: true, input: 'SECRET', expectedOutput: 'TERCES', marks: 5 },
        ],
      },
    };

    const view = toCandidateSafeQuestion(question);

    expect(view.codingProblem!.sampleTestCases).toHaveLength(1);
    expect(view.codingProblem!.sampleTestCases[0].testCaseId).toBe('t1');
    expect(view.codingProblem!.sampleTestCases.some(tc => tc.input === 'SECRET')).toBe(false);
    // No `marks` field at all on the candidate-safe test case type — internal scoring weight.
    expect((view.codingProblem!.sampleTestCases[0] as any).marks).toBeUndefined();
  });

  it('strips the correct flag from MCQ options entirely', () => {
    const question: AssessmentQuestion = {
      questionId: 'q2', type: 'SINGLE_CHOICE', order: 0, title: 'Pick one', marks: 5, negativeMarks: 0,
      tags: [],
      options: [
        { optionId: 'o1', text: 'Wrong', correct: false, order: 0 },
        { optionId: 'o2', text: 'Right', correct: true, order: 1 },
      ],
    };

    const view = toCandidateSafeQuestion(question);

    expect(view.options).toHaveLength(2);
    expect((view.options[1] as any).correct).toBeUndefined();
    expect(view.options[1].text).toBe('Right');
  });

  it('strips the SQL reference query but keeps the schema', () => {
    const question: AssessmentQuestion = {
      questionId: 'q3', type: 'SQL', order: 0, title: 'Top earners', marks: 10, negativeMarks: 0,
      tags: [], options: [],
      sqlProblem: {
        problemStatement: 'Find the top earner.',
        schemaScript: 'CREATE TABLE employees (...)',
        seedDataScript: 'INSERT INTO employees VALUES (...)',
        expectedResultQuery: 'SELECT * FROM employees ORDER BY salary DESC LIMIT 1',
        resultOrderMatters: false,
      },
    };

    const view = toCandidateSafeQuestion(question);

    expect(view.sqlProblem!.schemaScript).toContain('CREATE TABLE');
    expect((view.sqlProblem as any).expectedResultQuery).toBeUndefined();
  });

  it('never exposes descriptive grading guidance', () => {
    const question: AssessmentQuestion = {
      questionId: 'q4', type: 'DESCRIPTIVE', order: 0, title: 'Explain CAP theorem', marks: 10, negativeMarks: 0,
      tags: [], options: [],
      gradingGuidance: 'Look for mentions of consistency, availability, partition tolerance.',
    };

    const view = toCandidateSafeQuestion(question);

    expect((view as any).gradingGuidance).toBeUndefined();
    expect(view.title).toBe('Explain CAP theorem');
  });
});
