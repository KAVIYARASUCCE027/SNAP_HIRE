import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import QuestionEditor from './QuestionEditor';
import { assessmentService } from '../../../../api/assessmentService';
import { ToastProvider } from '../../../../contexts/ToastContext';
import type { AssessmentQuestion, AssessmentTemplate } from '../../../../api/assessmentService';

vi.mock('../../../../api/assessmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../api/assessmentService')>();
  return {
    ...actual,
    assessmentService: {
      ...actual.assessmentService,
      addTestCase: vi.fn(),
      updateQuestion: vi.fn(),
    },
  };
});

const baseQuestion: AssessmentQuestion = {
  questionId: 'q1', type: 'CODING', order: 0, title: 'Two Sum', marks: 10, negativeMarks: 0, tags: [], options: [],
  codingProblem: {
    examples: [], tags: [], starterCode: {}, allowedLanguages: ['python'], partialScoringEnabled: false,
    testCases: [],
  },
};

const templateWithOneTestCase = (): AssessmentTemplate => ({
  templateId: 'tmpl1', recruiterId: 'r1', title: 'T', status: 'DRAFT',
  allowedLanguages: [], randomizeQuestions: false, randomizeMcqOptions: false, defaultMaxAttempts: 1,
  totalMarks: 10, totalQuestionCount: 1, hasAssignments: false, locked: false,
  createdAt: '', updatedAt: '',
  sections: [{
    sectionId: 's1', title: 'Coding', order: 0,
    questions: [{
      ...baseQuestion,
      codingProblem: { ...baseQuestion.codingProblem!, testCases: [{ testCaseId: 't1', hidden: false, input: '2 3', expectedOutput: '5', marks: 1 }] },
    }],
  }],
});

describe('QuestionEditor — test case additions must not close the editor', () => {
  beforeEach(() => {
    vi.mocked(assessmentService.addTestCase).mockReset();
  });

  it('calls onTemplateSync but never onDone when a test case is added', async () => {
    vi.mocked(assessmentService.addTestCase).mockResolvedValue(templateWithOneTestCase());
    const onTemplateSync = vi.fn();
    const onDone = vi.fn();

    render(
      <ToastProvider>
        <QuestionEditor templateId="tmpl1" sectionId="s1" question={baseQuestion} onTemplateSync={onTemplateSync} onDone={onDone} />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Add Sample Case/i }));
    fireEvent.change(screen.getByPlaceholderText('Input'), { target: { value: '2 3' } });
    fireEvent.change(screen.getByPlaceholderText('Expected output'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(assessmentService.addTestCase).toHaveBeenCalledWith('tmpl1', 's1', 'q1', expect.objectContaining({ input: '2 3', expectedOutput: '5' })));

    expect(onTemplateSync).toHaveBeenCalledTimes(1);
    // This is the regression: adding a test case must not trigger the "whole question saved,
    // close the editor" callback — only the explicit "Back to Sections" button may do that.
    expect(onDone).not.toHaveBeenCalled();

    // The newly-added sample test case should now render, proving the editor re-rendered with
    // fresh data rather than showing stale state.
    expect(await screen.findByText(/in: 2 3 → out: 5/)).toBeInTheDocument();
  });

  it('only calls onDone when "Back to Sections" is explicitly clicked', () => {
    const onDone = vi.fn();
    render(
      <ToastProvider>
        <QuestionEditor templateId="tmpl1" sectionId="s1" question={baseQuestion} onTemplateSync={vi.fn()} onDone={onDone} />
      </ToastProvider>,
    );

    // Both the header's "← Back to Sections" and the footer's "Back to Sections" call onDone —
    // clicking either is a valid exit; this only needs to prove clicking one of them works.
    fireEvent.click(screen.getAllByRole('button', { name: /Back to Sections/i })[0]);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
