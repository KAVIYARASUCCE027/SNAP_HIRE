import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AssessmentPreview from './AssessmentPreview';
import { assessmentService } from '../../../api/assessmentService';
import type { AssessmentTemplate } from '../../../api/assessmentService';

vi.mock('../../../api/assessmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/assessmentService')>();
  return { ...actual, assessmentService: { ...actual.assessmentService, get: vi.fn() } };
});

const templateWithSecrets = (): AssessmentTemplate => ({
  templateId: 't1', recruiterId: 'r1', title: 'Backend Round', status: 'PUBLISHED',
  allowedLanguages: [], randomizeQuestions: false, randomizeMcqOptions: false, defaultMaxAttempts: 1,
  totalMarks: 15, totalQuestionCount: 2, hasAssignments: false, locked: false,
  createdAt: '', updatedAt: '',
  sections: [{
    sectionId: 's1', title: 'Round 1', order: 0,
    questions: [
      {
        questionId: 'q1', type: 'CODING', order: 0, title: 'Reverse a string', marks: 10, negativeMarks: 0, tags: [], options: [],
        codingProblem: {
          problemStatement: 'Reverse the input string.', examples: [], tags: [],
          starterCode: {}, allowedLanguages: ['python'], partialScoringEnabled: false,
          testCases: [
            { testCaseId: 'v1', hidden: false, input: 'abc', expectedOutput: 'cba', marks: 1 },
            { testCaseId: 'h1', hidden: true, input: 'TOP_SECRET_INPUT', expectedOutput: 'TOP_SECRET_OUTPUT', marks: 9 },
          ],
        },
      },
      {
        questionId: 'q2', type: 'SINGLE_CHOICE', order: 1, title: 'Pick the right one', marks: 5, negativeMarks: 0, tags: [],
        options: [
          { optionId: 'o1', text: 'Wrong answer', correct: false, order: 0 },
          { optionId: 'o2', text: 'Right answer', correct: true, order: 1 },
        ],
      },
    ],
  }],
});

const renderPreview = () =>
  render(
    <MemoryRouter initialEntries={['/recruiter/assessments/t1/preview']}>
      <Routes>
        <Route path="/recruiter/assessments/:templateId/preview" element={<AssessmentPreview />} />
      </Routes>
    </MemoryRouter>,
  );

describe('AssessmentPreview', () => {
  beforeEach(() => {
    vi.mocked(assessmentService.get).mockReset();
  });

  it('shows an error state (not a blank page) when the template fails to load — e.g. a cross-tenant 403/404', async () => {
    vi.mocked(assessmentService.get).mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: {} },
    });

    renderPreview();

    expect(await screen.findByText("Couldn't load this assessment")).toBeInTheDocument();
  });

  it('always shows the obvious RECRUITER PREVIEW banner so this can never be mistaken for a real candidate attempt', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(templateWithSecrets());

    renderPreview();

    expect(await screen.findByText(/RECRUITER PREVIEW/)).toBeInTheDocument();
  });

  it('never renders a hidden test case\'s secret input/output anywhere on the page', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(templateWithSecrets());

    renderPreview();
    await screen.findByText(/Reverse a string/);

    expect(screen.queryByText(/TOP_SECRET_INPUT/)).not.toBeInTheDocument();
    expect(screen.queryByText(/TOP_SECRET_OUTPUT/)).not.toBeInTheDocument();
    // The visible sample case must still render — proving the redaction filters by `hidden`,
    // it doesn't just hide every test case indiscriminately.
    expect(screen.getByText(/Input: abc/)).toBeInTheDocument();
  });

  it('renders MCQ options with no visual indication of which one is correct', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(templateWithSecrets());

    renderPreview();
    await screen.findByText(/Pick the right one/);

    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(radios).toHaveLength(2);
    radios.forEach(r => {
      expect(r).toBeDisabled(); // preview options are inert, not a real interactive attempt
      expect(r.checked).toBe(false); // never pre-selects the correct answer
    });
    expect(screen.getByText('Wrong answer')).toBeInTheDocument();
    expect(screen.getByText('Right answer')).toBeInTheDocument();
  });
});
