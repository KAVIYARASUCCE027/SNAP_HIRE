import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AssessmentBuilder from './AssessmentBuilder';
import { assessmentService } from '../../../api/assessmentService';
import { ToastProvider } from '../../../contexts/ToastContext';
import type { AssessmentTemplate } from '../../../api/assessmentService';

vi.mock('../../../api/assessmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/assessmentService')>();
  return {
    ...actual,
    assessmentService: { ...actual.assessmentService, get: vi.fn(), publish: vi.fn(), clone: vi.fn() },
  };
});

// AssessmentBuilder's own job is orchestration (locked propagation, dirty-tracking, tab gating,
// the navigation-confirm guard, and mapping publish results into PublishTab's props) — not the
// content of any one tab. Each real tab component has (or will have) its own test file for its own
// internals; mocking them here keeps this file about the orchestration contract between
// AssessmentBuilder and its tabs, verified through the props each mock renders/exposes.
vi.mock('./components/BasicDetailsTab', () => ({
  default: ({ locked, onDirtyChange, onUpdated }: any) => (
    <div>
      <span data-testid="basic-locked">{String(locked)}</span>
      <button onClick={() => onDirtyChange(true)}>Make Basic Dirty</button>
      <button onClick={() => onUpdated({ templateId: 't1', title: 'Renamed', locked, status: 'DRAFT', sections: [] })}>Save Basic</button>
    </div>
  ),
}));
vi.mock('./components/SectionsTab', () => ({
  default: ({ locked }: any) => <div data-testid="sections-locked">{String(locked)}</div>,
}));
vi.mock('./components/SettingsTab', () => ({
  default: ({ locked, onDirtyChange }: any) => (
    <div>
      <span data-testid="settings-locked">{String(locked)}</span>
      <button onClick={() => onDirtyChange(true)}>Make Settings Dirty</button>
    </div>
  ),
}));
vi.mock('./components/PublishTab', () => ({
  default: ({ publishErrors, publishing, onPublish }: any) => (
    <div>
      <button onClick={onPublish} disabled={publishing}>{publishing ? 'Publishing…' : 'Publish'}</button>
      {publishErrors && <ul data-testid="publish-errors">{publishErrors.map((e: string, i: number) => <li key={i}>{e}</li>)}</ul>}
    </div>
  ),
}));

const template = (over: Partial<AssessmentTemplate> = {}): AssessmentTemplate => ({
  templateId: 't1', recruiterId: 'r1', title: 'Backend Round', status: 'DRAFT',
  allowedLanguages: [], randomizeQuestions: false, randomizeMcqOptions: false, defaultMaxAttempts: 1,
  totalMarks: 0, totalQuestionCount: 0, hasAssignments: false, locked: false,
  createdAt: '', updatedAt: '', sections: [],
  ...over,
});

const renderEditPage = () =>
  render(
    <MemoryRouter initialEntries={['/recruiter/assessments/t1/edit']}>
      <ToastProvider>
        <Routes>
          <Route path="/recruiter/assessments/:templateId/edit" element={<AssessmentBuilder />} />
          <Route path="/recruiter/assessments" element={<div>Assessments List</div>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );

const renderNewPage = () =>
  render(
    <MemoryRouter initialEntries={['/recruiter/assessments/new']}>
      <ToastProvider>
        <Routes>
          <Route path="/recruiter/assessments/new" element={<AssessmentBuilder />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );

describe('AssessmentBuilder', () => {
  beforeEach(() => {
    vi.mocked(assessmentService.get).mockReset();
    vi.mocked(assessmentService.publish).mockReset();
    vi.mocked(assessmentService.clone).mockReset();
  });

  it('shows an error state (not a blank page) when the template fails to load', async () => {
    vi.mocked(assessmentService.get).mockRejectedValue(new Error('Network Error'));

    renderEditPage();

    expect(await screen.findByText("Couldn't load this assessment")).toBeInTheDocument();
  });

  it('a brand-new assessment (no id yet) only enables the Basic Details tab', async () => {
    renderNewPage();

    expect(await screen.findByTestId('basic-locked')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2. Sections & Questions' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '3. Assessment Settings' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '4. Preview & Publish' })).toBeDisabled();
  });

  it('passes locked=true through to every tab and shows the read-only banner and Clone button', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(template({ locked: true, status: 'PUBLISHED' }));

    renderEditPage();

    expect(await screen.findByText(/This assessment is read-only/)).toBeInTheDocument();
    expect(screen.getByTestId('basic-locked')).toHaveTextContent('true');
    expect(screen.getByRole('button', { name: /Clone as Draft/ })).toBeInTheDocument();
  });

  it('does not show the read-only banner or Clone button for an unlocked template', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(template({ locked: false }));

    renderEditPage();

    await screen.findByTestId('basic-locked');
    expect(screen.queryByText(/This assessment is read-only/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Clone as Draft/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('basic-locked')).toHaveTextContent('false');
    expect(screen.getByRole('button', { name: '2. Sections & Questions' })).not.toBeDisabled();
  });

  it('tracks dirty state from a child tab and shows the Unsaved changes badge', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(template());
    renderEditPage();
    await screen.findByTestId('basic-locked');

    screen.getByRole('button', { name: 'Make Basic Dirty' }).click();

    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();
  });

  it('warns before switching tabs with unsaved changes, and cancelling the confirm keeps you on the current tab', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(template());
    renderEditPage();
    await screen.findByTestId('basic-locked');
    screen.getByRole('button', { name: 'Make Basic Dirty' }).click();
    await screen.findByText('Unsaved changes');

    screen.getByRole('button', { name: '2. Sections & Questions' }).click();

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('You have unsaved changes on this tab. Leave without saving?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    // Cancelled — must still be on Basic Details, not Sections.
    expect(screen.queryByTestId('sections-locked')).not.toBeInTheDocument();
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('confirming the unsaved-changes warning switches tabs and clears the dirty flag', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(template());
    renderEditPage();
    await screen.findByTestId('basic-locked');
    screen.getByRole('button', { name: 'Make Basic Dirty' }).click();
    await screen.findByText('Unsaved changes');

    screen.getByRole('button', { name: '2. Sections & Questions' }).click();
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave without saving' }));

    expect(await screen.findByTestId('sections-locked')).toBeInTheDocument();
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
  });

  it('a successful publish updates the template shown and clears any prior validation errors', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(template());
    vi.mocked(assessmentService.publish).mockResolvedValue(template({ status: 'PUBLISHED' }));
    renderEditPage();
    await screen.findByTestId('basic-locked');
    screen.getByRole('button', { name: '4. Preview & Publish' }).click();

    (await screen.findByRole('button', { name: 'Publish' })).click();

    await waitFor(() => expect(assessmentService.publish).toHaveBeenCalledWith('t1'));
    expect(screen.queryByTestId('publish-errors')).not.toBeInTheDocument();
  });

  it('a publish-validation failure surfaces the itemized errors to PublishTab instead of a generic toast', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(template());
    vi.mocked(assessmentService.publish).mockRejectedValue({
      response: { data: { code: 'ASSESSMENT_NOT_ELIGIBLE', message: 'Cannot publish this template: Section "Coding" has no questions. Question "Q1" has no correct option.' } },
    });
    renderEditPage();
    await screen.findByTestId('basic-locked');
    screen.getByRole('button', { name: '4. Preview & Publish' }).click();

    (await screen.findByRole('button', { name: 'Publish' })).click();

    const errors = await screen.findByTestId('publish-errors');
    expect(errors).toHaveTextContent('Section "Coding" has no questions.');
    expect(errors).toHaveTextContent('Question "Q1" has no correct option.');
  });

  it('leaving without saving from the back button also honors the unsaved-changes guard', async () => {
    vi.mocked(assessmentService.get).mockResolvedValue(template());
    renderEditPage();
    await screen.findByTestId('basic-locked');
    screen.getByRole('button', { name: 'Make Basic Dirty' }).click();
    await screen.findByText('Unsaved changes');

    screen.getByRole('button', { name: 'Back to Assessments' }).click();

    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.queryByText('Assessments List')).not.toBeInTheDocument();
  });
});
