import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import CodingQuestionForm from './CodingQuestionForm';
import { assessmentService } from '../../../../api/assessmentService';
import { ToastProvider } from '../../../../contexts/ToastContext';
import type { AssessmentQuestion, AssessmentTemplate, CodingProblemRequest } from '../../../../api/assessmentService';

vi.mock('../../../../api/assessmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../api/assessmentService')>();
  return {
    ...actual,
    assessmentService: { ...actual.assessmentService, addTestCase: vi.fn(), deleteTestCase: vi.fn() },
  };
});

const baseValue: CodingProblemRequest = {
  problemStatement: 'Reverse a string.',
  inputFormat: 'A string s.',
  outputFormat: 'The reversed string.',
  constraints: '',
  explanation: '',
  executionMode: 'STANDARD_INPUT',
  timeLimitMs: 2000,
  memoryLimitMb: 256,
  partialScoringEnabled: false,
  allowedLanguages: [],
  starterCode: {},
};

const savedQuestion = (over: Partial<AssessmentQuestion> = {}): AssessmentQuestion => ({
  questionId: 'q1', type: 'CODING', order: 0, title: 'Reverse a string', marks: 10, negativeMarks: 0, tags: [], options: [],
  codingProblem: {
    examples: [], tags: [], starterCode: {}, allowedLanguages: [], partialScoringEnabled: false,
    testCases: [
      { testCaseId: 't1', hidden: false, input: 'abc', expectedOutput: 'cba', marks: 1 },
      { testCaseId: 't2', hidden: true, input: 'SECRET', expectedOutput: 'TERCES', marks: 5 },
    ],
  },
  ...over,
});

const renderForm = (props: Partial<React.ComponentProps<typeof CodingQuestionForm>> = {}) =>
  render(
    <ToastProvider>
      <CodingQuestionForm
        value={baseValue}
        onChange={vi.fn()}
        templateId="tmpl1"
        sectionId="s1"
        question={null}
        onTestCasesChanged={vi.fn()}
        {...props}
      />
    </ToastProvider>,
  );

describe('CodingQuestionForm', () => {
  beforeEach(() => {
    vi.mocked(assessmentService.addTestCase).mockReset();
    vi.mocked(assessmentService.deleteTestCase).mockReset();
  });

  it('renders the given field values', () => {
    renderForm();

    expect(screen.getByDisplayValue('Reverse a string.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('A string s.')).toBeInTheDocument();
  });

  it('editing a field merges into onChange rather than replacing the whole object', () => {
    const onChange = vi.fn();
    renderForm({ onChange });

    fireEvent.change(screen.getByDisplayValue('Reverse a string.'), { target: { value: 'Reverse a list.' } });

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, problemStatement: 'Reverse a list.' });
  });

  it('toggling a language checkbox adds it to allowedLanguages', () => {
    const onChange = vi.fn();
    renderForm({ onChange });

    fireEvent.click(screen.getByRole('checkbox', { name: /python/i }));

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, allowedLanguages: ['python'] });
  });

  it('toggling an already-selected language removes it', () => {
    const onChange = vi.fn();
    renderForm({ value: { ...baseValue, allowedLanguages: ['python', 'java'] }, onChange });

    fireEvent.click(screen.getByRole('checkbox', { name: /^python$/i }));

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, allowedLanguages: ['java'] });
  });

  it('shows a starter-code editor only once at least one language is selected', () => {
    const { rerender } = renderForm({ value: baseValue });
    expect(screen.queryByText('Starter Code')).not.toBeInTheDocument();

    rerender(
      <ToastProvider>
        <CodingQuestionForm
          value={{ ...baseValue, allowedLanguages: ['python'] }}
          onChange={vi.fn()} templateId="tmpl1" sectionId="s1" question={null} onTestCasesChanged={vi.fn()}
        />
      </ToastProvider>,
    );
    expect(screen.getByText('Starter Code')).toBeInTheDocument();
  });

  it('shows a "save first" notice instead of the test-case UI when the question has not been saved yet', () => {
    renderForm({ question: null });

    expect(screen.getByText(/Save this question first/)).toBeInTheDocument();
    expect(screen.queryByText(/Add Sample Case/)).not.toBeInTheDocument();
  });

  it('separates visible (sample) and hidden test cases once the question exists', () => {
    renderForm({ question: savedQuestion() });

    expect(screen.getByText(/Sample \(visible to candidates\) — 1/)).toBeInTheDocument();
    expect(screen.getByText(/Hidden \(never shown to candidates\) — 1/)).toBeInTheDocument();
    expect(screen.getByText(/in: abc → out: cba/)).toBeInTheDocument();
    expect(screen.getByText(/in: SECRET → out: TERCES/)).toBeInTheDocument();
  });

  it('adds a hidden test case through the dedicated hidden-case flow', async () => {
    const onTestCasesChanged = vi.fn();
    vi.mocked(assessmentService.addTestCase).mockResolvedValue({} as AssessmentTemplate);
    renderForm({ question: savedQuestion(), onTestCasesChanged });

    fireEvent.click(screen.getByRole('button', { name: /Add Hidden Case/ }));
    fireEvent.change(screen.getByPlaceholderText('Input'), { target: { value: '5' } });
    fireEvent.change(screen.getByPlaceholderText('Expected output'), { target: { value: '25' } });
    // Hidden test cases don't show an explanation field at all.
    expect(screen.queryByPlaceholderText('Explanation (optional)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(assessmentService.addTestCase).toHaveBeenCalledWith(
        'tmpl1', 's1', 'q1', expect.objectContaining({ hidden: true, input: '5', expectedOutput: '25' })));
    expect(onTestCasesChanged).toHaveBeenCalled();
  });

  it('deletes a test case after confirmation', async () => {
    vi.mocked(assessmentService.deleteTestCase).mockResolvedValue({} as AssessmentTemplate);
    const onTestCasesChanged = vi.fn();
    renderForm({ question: savedQuestion(), onTestCasesChanged });

    fireEvent.click(screen.getAllByRole('button', { name: '' }).find(b => b.querySelector('svg.lucide-trash-2'))!);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete this test case?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete test case' }));
    await waitFor(() => expect(assessmentService.deleteTestCase).toHaveBeenCalled());
    expect(onTestCasesChanged).toHaveBeenCalled();
  });

  it('does not delete when the confirmation is cancelled', async () => {
    renderForm({ question: savedQuestion() });

    fireEvent.click(screen.getAllByRole('button', { name: '' }).find(b => b.querySelector('svg.lucide-trash-2'))!);

    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(assessmentService.deleteTestCase).not.toHaveBeenCalled();
  });
});
