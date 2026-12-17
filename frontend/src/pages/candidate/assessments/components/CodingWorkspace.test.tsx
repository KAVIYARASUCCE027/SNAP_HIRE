import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CodingWorkspace from './CodingWorkspace';
import { assessmentAttemptService } from '../../../../api/assessmentAttemptService';
import type { CandidateAnswer, CodeRunResult, WorkspaceQuestion } from '../../../../api/assessmentAttemptService';

vi.mock('../../../../api/assessmentAttemptService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../api/assessmentAttemptService')>();
  return {
    ...actual,
    assessmentAttemptService: { ...actual.assessmentAttemptService, runCode: vi.fn(), submitCode: vi.fn() },
  };
});

// CodeMirror needs layout APIs jsdom lacks; the editor's behaviour isn't what these tests are about.
vi.mock('../../../../components/code/CodeEditor', () => ({
  default: ({ value, onChange, ariaLabel }: { value: string; onChange?: (v: string) => void; ariaLabel?: string }) => (
    <textarea aria-label={ariaLabel} value={value} onChange={e => onChange?.(e.target.value)} />
  ),
}));

const item: WorkspaceQuestion = {
  sectionId: 's-1',
  sectionTitle: 'Coding',
  question: {
    questionId: 'q-1', type: 'CODING', order: 0, title: 'Sum of two numbers', marks: 10, negativeMarks: 0, tags: [], options: [],
    codingProblem: {
      problemStatement: 'Print a + b.',
      examples: [],
      starterCode: { python: 'a, b = map(int, input().split())\n' },
      allowedLanguages: ['python', 'javascript'],
      sampleTestCases: [{ testCaseId: 't-1', input: '2 3', expectedOutput: '5' }],
      timeLimitMs: 2000,
      memoryLimitMb: 256,
    },
  },
};

const answer: CandidateAnswer = { selectedOptionIds: [], language: 'python', code: 'a, b = map(int, input().split())\nprint(a * b)\n' };

const runResult: CodeRunResult = {
  questionId: 'q-1', language: 'python', verdict: 'WRONG_ANSWER', passedCount: 0, totalCount: 1, complete: true,
  results: [{ testCaseId: 't-1', hidden: false, verdict: 'WRONG_ANSWER', passed: false, input: '2 3', expectedOutput: '5', actualOutput: '6\n', timeMs: 41, weight: 1 }],
};

const submitResult: CodeRunResult = {
  questionId: 'q-1', language: 'python', verdict: 'WRONG_ANSWER', passedCount: 1, totalCount: 2, complete: true, current: true,
  evaluatedAt: '2026-11-15T10:00:00Z',
  results: [
    { testCaseId: 't-1', hidden: false, verdict: 'ACCEPTED', passed: true, input: '2 3', expectedOutput: '5', actualOutput: '5\n', timeMs: 40, weight: 1 },
    { testCaseId: 'h-1', hidden: true, verdict: 'WRONG_ANSWER', passed: false, timeMs: 38, weight: 1 },
  ],
};

const renderWorkspace = (overrides: Partial<React.ComponentProps<typeof CodingWorkspace>> = {}) => {
  const props = {
    attemptId: 'att-1', item, answer, onChange: vi.fn(), onSubmitted: vi.fn(), onAttemptEnded: vi.fn(), ...overrides,
  };
  render(<CodingWorkspace {...props} />);
  return props;
};

describe('CodingWorkspace', () => {
  beforeEach(() => vi.clearAllMocks());

  it('runs the sample cases and shows what the code printed against what was expected', async () => {
    vi.mocked(assessmentAttemptService.runCode).mockResolvedValue(runResult);
    renderWorkspace();

    fireEvent.click(screen.getByRole('button', { name: /^run$/i }));

    // Once as the run's verdict, once on the failing case.
    expect(await screen.findAllByText('Wrong Answer')).toHaveLength(2);
    expect(assessmentAttemptService.runCode).toHaveBeenCalledWith('att-1', 'q-1', { language: 'python', code: answer.code, customInput: undefined });
    expect(screen.getByText('0 / 1 sample cases passed')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
  });

  it('sends the custom input when the custom case is selected', async () => {
    vi.mocked(assessmentAttemptService.runCode).mockResolvedValue({ ...runResult, customResult: { hidden: false, verdict: 'ACCEPTED', passed: false, input: '10 20', actualOutput: '200\n', weight: 0 } });
    renderWorkspace();

    fireEvent.click(screen.getByRole('tab', { name: 'Custom input' }));
    fireEvent.change(screen.getByLabelText('Custom input'), { target: { value: '10 20' } });
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }));

    await waitFor(() => expect(assessmentAttemptService.runCode).toHaveBeenCalledWith('att-1', 'q-1',
      { language: 'python', code: answer.code, customInput: '10 20' }));
  });

  it('submits every case and never shows a hidden case\'s input', async () => {
    vi.mocked(assessmentAttemptService.submitCode).mockResolvedValue(submitResult);
    const props = renderWorkspace();

    fireEvent.click(screen.getByRole('button', { name: /^submit$/i }));

    expect(await screen.findByText('1 / 2 test cases passed')).toBeInTheDocument();
    expect(props.onSubmitted).toHaveBeenCalledWith(submitResult);
    fireEvent.click(screen.getByRole('tab', { name: /hidden 1/i }));
    expect(screen.getByText(/judged without showing their input/i)).toBeInTheDocument();
    expect(screen.getByText(/Last submission: Wrong Answer · 1\/2/)).toBeInTheDocument();
  });

  it('hands a 409 to the exam, which finds out how the attempt ended', async () => {
    vi.mocked(assessmentAttemptService.runCode).mockRejectedValue({ response: { status: 409, data: { message: 'This attempt is no longer accepting answers.' } } });
    const props = renderWorkspace();

    fireEvent.click(screen.getByRole('button', { name: /^run$/i }));

    await waitFor(() => expect(props.onAttemptEnded).toHaveBeenCalled());
  });

  it('switching to a language with nothing written swaps in its starter code', () => {
    const props = renderWorkspace({ answer: { selectedOptionIds: [], language: 'python', code: item.question.codingProblem!.starterCode.python } });

    fireEvent.change(screen.getByLabelText('Programming language'), { target: { value: 'javascript' } });

    expect(props.onChange).toHaveBeenCalledWith({ language: 'javascript', code: '' }, true);
  });
});
