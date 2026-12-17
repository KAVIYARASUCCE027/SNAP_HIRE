import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import BasicDetailsTab from './BasicDetailsTab';
import { assessmentService } from '../../../../api/assessmentService';
import { jobService } from '../../../../api/jobService';
import { ToastProvider } from '../../../../contexts/ToastContext';
import type { AssessmentTemplate } from '../../../../api/assessmentService';
import type { Job } from '../../../../api/jobService';

vi.mock('../../../../api/assessmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../api/assessmentService')>();
  return { ...actual, assessmentService: { ...actual.assessmentService, create: vi.fn(), update: vi.fn() } };
});
vi.mock('../../../../api/jobService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../api/jobService')>();
  return { ...actual, jobService: { ...actual.jobService, getMyJobs: vi.fn() } };
});

const job = (over: Partial<Job> = {}): Job => ({ id: 'job1', recruiterId: 'r1', title: 'Backend Engineer', status: 'PUBLISHED', ...over } as Job);

const template = (over: Partial<AssessmentTemplate> = {}): AssessmentTemplate => ({
  templateId: 'tmpl1', recruiterId: 'r1', title: 'Backend Round', description: 'Existing desc',
  status: 'DRAFT', durationMinutes: 45, allowedLanguages: [], randomizeQuestions: false,
  randomizeMcqOptions: false, defaultMaxAttempts: 2, totalMarks: 20, totalQuestionCount: 3,
  hasAssignments: false, locked: false, createdAt: '', updatedAt: '', sections: [],
  ...over,
});

const renderTab = (props: Partial<React.ComponentProps<typeof BasicDetailsTab>> = {}) =>
  render(
    <ToastProvider>
      <BasicDetailsTab
        template={template()} locked={false}
        onDirtyChange={vi.fn()} onCreated={vi.fn()} onUpdated={vi.fn()}
        {...props}
      />
    </ToastProvider>,
  );

describe('BasicDetailsTab', () => {
  beforeEach(() => {
    vi.mocked(assessmentService.create).mockReset();
    vi.mocked(assessmentService.update).mockReset();
    vi.mocked(jobService.getMyJobs).mockReset();
    vi.mocked(jobService.getMyJobs).mockResolvedValue({ content: [job()], page: 0, size: 100, totalElements: 1, totalPages: 1 } as any);
  });

  it('pre-fills the form from the given template', () => {
    renderTab();

    expect(screen.getByDisplayValue('Backend Round')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Existing desc')).toBeInTheDocument();
    expect(screen.getByDisplayValue('45')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2')).toBeInTheDocument();
  });

  it('reports dirty on the first edit', () => {
    const onDirtyChange = vi.fn();
    renderTab({ onDirtyChange });

    fireEvent.change(screen.getByDisplayValue('Backend Round'), { target: { value: 'Backend Round v2' } });

    expect(onDirtyChange).toHaveBeenCalledWith(true);
  });

  it('refuses to save with a blank title and never calls the API', () => {
    renderTab();
    fireEvent.change(screen.getByDisplayValue('Backend Round'), { target: { value: '   ' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save Basic Details' }));

    expect(screen.getByText('Title is required.')).toBeInTheDocument();
    expect(assessmentService.update).not.toHaveBeenCalled();
  });

  it('saves an existing template via update() and reports success upward', async () => {
    const onUpdated = vi.fn();
    vi.mocked(assessmentService.update).mockResolvedValue(template({ title: 'Renamed' }));
    renderTab({ onUpdated });

    fireEvent.change(screen.getByDisplayValue('Backend Round'), { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Basic Details' }));

    await waitFor(() => expect(assessmentService.update).toHaveBeenCalledWith('tmpl1', expect.objectContaining({ title: 'Renamed' })));
    expect(onUpdated).toHaveBeenCalled();
  });

  it('creates a brand-new template via create() when there is no template yet', async () => {
    const onCreated = vi.fn();
    vi.mocked(assessmentService.create).mockResolvedValue(template({ templateId: 'new-1' }));
    renderTab({ template: null, onCreated });

    fireEvent.change(screen.getByPlaceholderText(/Backend Engineer/), { target: { value: 'Frontend Round' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Assessment' }));

    await waitFor(() => expect(assessmentService.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Frontend Round' })));
    expect(onCreated).toHaveBeenCalledWith(template({ templateId: 'new-1' }));
  });

  it('locked: every field is disabled and no Save button is rendered', () => {
    renderTab({ locked: true });

    expect(screen.getByDisplayValue('Backend Round')).toBeDisabled();
    expect(screen.getByDisplayValue('45')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save Basic Details' })).not.toBeInTheDocument();
  });

  it('searches the recruiter\'s own jobs and links the selected one', async () => {
    renderTab({ template: template({ jobId: undefined }) });
    await waitFor(() => expect(jobService.getMyJobs).toHaveBeenCalled());

    fireEvent.change(screen.getByPlaceholderText('Search your job postings…'), { target: { value: 'Backend' } });

    fireEvent.click(await screen.findByText('Backend Engineer'));

    expect(screen.getByText('Backend Engineer')).toBeInTheDocument(); // now shown as the selected badge
    expect(screen.queryByPlaceholderText('Search your job postings…')).not.toBeInTheDocument();
  });

  it('clears a linked job when the remove button is clicked', () => {
    renderTab({ template: template({ jobId: 'job1' }) });

    fireEvent.click(screen.getByRole('button', { name: '' })); // the X icon-only clear button

    expect(screen.getByPlaceholderText('Search your job postings…')).toBeInTheDocument();
  });
});
