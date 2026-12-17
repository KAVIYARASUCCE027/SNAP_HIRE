import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import SectionsTab from './SectionsTab';
import { assessmentService } from '../../../../api/assessmentService';
import { ToastProvider } from '../../../../contexts/ToastContext';
import type { AssessmentTemplate } from '../../../../api/assessmentService';

vi.mock('../../../../api/assessmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../api/assessmentService')>();
  return {
    ...actual,
    assessmentService: {
      ...actual.assessmentService,
      addSection: vi.fn(), updateSection: vi.fn(), deleteSection: vi.fn(), reorderSections: vi.fn(),
      deleteQuestion: vi.fn(), reorderQuestions: vi.fn(),
    },
  };
});

// QuestionEditor has its own test file for its own internals — SectionsTab's job here is the
// section/question list, add/rename/delete/reorder orchestration, and locked-gating, not the
// question editor's content, so it's mocked to a minimal stand-in.
vi.mock('./QuestionEditor', () => ({
  default: ({ sectionId, question, onDone }: any) => (
    <div>
      <span data-testid="editor-section">{sectionId}</span>
      <span data-testid="editor-question">{question ? question.questionId : 'new'}</span>
      <button onClick={onDone}>Close Editor</button>
    </div>
  ),
}));

const template = (over: Partial<AssessmentTemplate> = {}): AssessmentTemplate => ({
  templateId: 'tmpl1', recruiterId: 'r1', title: 'T', status: 'DRAFT',
  allowedLanguages: [], randomizeQuestions: false, randomizeMcqOptions: false, defaultMaxAttempts: 1,
  totalMarks: 0, totalQuestionCount: 0, hasAssignments: false, locked: false,
  createdAt: '', updatedAt: '',
  sections: [
    { sectionId: 's1', title: 'Section One', order: 0, questions: [
      { questionId: 'q1', type: 'CODING', order: 0, title: 'Q One', marks: 10, negativeMarks: 0, tags: [], options: [] },
      { questionId: 'q2', type: 'DESCRIPTIVE', order: 1, title: 'Q Two', marks: 5, negativeMarks: 0, tags: [], options: [] },
    ] },
    { sectionId: 's2', title: 'Section Two', order: 1, questions: [] },
  ],
  ...over,
});

const renderTab = (props: Partial<React.ComponentProps<typeof SectionsTab>> = {}) =>
  render(
    <ToastProvider>
      <SectionsTab template={template()} locked={false} onChange={vi.fn()} {...props} />
    </ToastProvider>,
  );

describe('SectionsTab', () => {
  beforeEach(() => {
    Object.values(assessmentService).forEach(fn => typeof fn === 'function' && 'mockReset' in fn && (fn as any).mockReset());
  });

  it('shows the empty state when there are no sections', () => {
    renderTab({ template: template({ sections: [] }) });

    expect(screen.getByText('No sections yet')).toBeInTheDocument();
  });

  it('renders every section and question, expanded by default', () => {
    renderTab();

    expect(screen.getByText('Section One')).toBeInTheDocument();
    expect(screen.getByText('Section Two')).toBeInTheDocument();
    expect(screen.getByText('Q One')).toBeInTheDocument();
    expect(screen.getByText('Q Two')).toBeInTheDocument();
  });

  it('adds a new section and expands it', async () => {
    const onChange = vi.fn();
    const withNewSection = template();
    withNewSection.sections.push({ sectionId: 's3', title: 'New Round', order: 2, questions: [] });
    vi.mocked(assessmentService.addSection).mockResolvedValue(withNewSection);
    renderTab({ onChange });

    fireEvent.click(screen.getByRole('button', { name: /Add Section/ }));
    fireEvent.change(screen.getByPlaceholderText(/Section title/), { target: { value: 'New Round' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(assessmentService.addSection).toHaveBeenCalledWith('tmpl1', { title: 'New Round' }));
    expect(onChange).toHaveBeenCalledWith(withNewSection);
  });

  it('does not call addSection for a blank title', () => {
    renderTab();
    fireEvent.click(screen.getByRole('button', { name: /Add Section/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(assessmentService.addSection).not.toHaveBeenCalled();
  });

  it('renames a section', async () => {
    const onChange = vi.fn();
    vi.mocked(assessmentService.updateSection).mockResolvedValue(template());
    renderTab({ onChange });

    const editButtons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-square-pen, svg.lucide-edit'));
    fireEvent.click(editButtons[0]);
    const input = screen.getByDisplayValue('Section One');
    fireEvent.change(input, { target: { value: 'Renamed Section' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(assessmentService.updateSection).toHaveBeenCalledWith(
        'tmpl1', 's1', expect.objectContaining({ title: 'Renamed Section' })));
    expect(onChange).toHaveBeenCalled();
  });

  it('deletes a section after confirmation, and shows a toast, and calls onChange', async () => {
    const onChange = vi.fn();
    vi.mocked(assessmentService.deleteSection).mockResolvedValue(template({ sections: [] }));
    renderTab({ onChange });

    const deleteButtons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-trash-2'));
    fireEvent.click(deleteButtons[0]);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete section "Section One"');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete section' }));
    await waitFor(() => expect(assessmentService.deleteSection).toHaveBeenCalledWith('tmpl1', 's1'));
    expect(onChange).toHaveBeenCalled();
    expect(await screen.findByText('Section deleted.')).toBeInTheDocument();
  });

  it('does not delete a section when the confirmation is cancelled', async () => {
    renderTab();

    const deleteButtons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-trash-2'));
    fireEvent.click(deleteButtons[0]);

    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(assessmentService.deleteSection).not.toHaveBeenCalled();
  });

  it('moving a section down calls reorderSections with the swapped id order through the real backend endpoint (not local re-sorting)', async () => {
    const onChange = vi.fn();
    vi.mocked(assessmentService.reorderSections).mockResolvedValue(template());
    renderTab({ onChange });

    const downButtons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-arrow-down'));
    // The first ArrowDown belongs to Section One's section-level reorder control.
    fireEvent.click(downButtons[0]);

    await waitFor(() => expect(assessmentService.reorderSections).toHaveBeenCalledWith('tmpl1', { orderedIds: ['s2', 's1'] }));
    expect(onChange).toHaveBeenCalled();
  });

  it('the first section cannot move up and the last cannot move down', () => {
    renderTab();

    const upButtons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-arrow-up'));
    const downButtons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-arrow-down'));
    // Section-level up/down render first (before any question-level arrows): Section One's pair,
    // then its two questions' pairs, then Section Two's pair.
    expect(upButtons[0]).toBeDisabled(); // Section One can't move up — it's already first.
    expect(downButtons[0]).not.toBeDisabled(); // Section One can move down, into Section Two's slot.
    expect(downButtons[downButtons.length - 1]).toBeDisabled(); // Section Two can't move down — it's already last.
  });

  it('deletes a question after confirmation', async () => {
    const onChange = vi.fn();
    vi.mocked(assessmentService.deleteQuestion).mockResolvedValue(template());
    renderTab({ onChange });

    const deleteButtons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-trash-2'));
    // deleteButtons[0] is the section delete; the question deletes follow.
    fireEvent.click(deleteButtons[1]);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete question "Q One"');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete question' }));
    await waitFor(() => expect(assessmentService.deleteQuestion).toHaveBeenCalledWith('tmpl1', 's1', 'q1'));
    expect(onChange).toHaveBeenCalled();
  });

  it('opens the question editor for a new question and closes back to the list', () => {
    renderTab();

    fireEvent.click(screen.getAllByRole('button', { name: /Add Question/ })[0]);

    expect(screen.getByTestId('editor-question')).toHaveTextContent('new');
    fireEvent.click(screen.getByRole('button', { name: 'Close Editor' }));
    expect(screen.getByText('Section One')).toBeInTheDocument();
  });

  it('opens the question editor pre-loaded for editing an existing question', () => {
    renderTab();

    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);

    expect(screen.getByTestId('editor-question')).toHaveTextContent('q1');
  });

  // ---------- Locked: read-only rendering, every mutation control disabled ----------

  it('locked: hides every mutation control (reorder, add/rename/delete section, add/delete question)', () => {
    renderTab({ locked: true });

    expect(screen.queryByRole('button', { name: /Add Section/ })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button').filter(b => b.querySelector('svg.lucide-arrow-up, svg.lucide-arrow-down'))).toHaveLength(0);
    expect(screen.queryAllByRole('button').filter(b => b.querySelector('svg.lucide-trash-2'))).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Add Question/ })).not.toBeInTheDocument();
  });

  it('locked: the Edit action becomes View (read-only), and still opens the editor', () => {
    renderTab({ locked: true });

    const viewButtons = screen.getAllByRole('button', { name: 'View' });
    expect(viewButtons.length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();

    fireEvent.click(viewButtons[0]);
    expect(screen.getByTestId('editor-question')).toHaveTextContent('q1');
  });

  // ---------- Error handling: a rejected mutation surfaces a toast instead of crashing ----------

  it('shows an error toast and does not call onChange when a mutation fails (e.g. a 409 lock conflict from a concurrent change)', async () => {
    const onChange = vi.fn();
    // getErrorMessage() only recognizes this as a backend error response (vs. a network/client
    // error) via axios.isAxiosError, which checks the isAxiosError marker — a plain object
    // literal without it falls through to a generic message instead of the real one below.
    vi.mocked(assessmentService.deleteSection).mockRejectedValue({
      isAxiosError: true,
      response: { data: { message: 'This assessment template was modified concurrently — refresh and try again.' } },
    });
    renderTab({ onChange });

    const deleteButtons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-trash-2'));
    fireEvent.click(deleteButtons[0]);
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete section' }));

    expect(await screen.findByText(/modified concurrently/)).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
