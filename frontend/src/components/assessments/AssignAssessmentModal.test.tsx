import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AssignAssessmentModal from './AssignAssessmentModal';
import { assessmentService } from '../../api/assessmentService';
import { proctoringMonitorService } from '../../api/proctoringMonitorService';

vi.mock('../../api/assessmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/assessmentService')>();
  return { ...actual, assessmentService: { ...actual.assessmentService, listMine: vi.fn() } };
});
vi.mock('../../api/proctoringMonitorService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/proctoringMonitorService')>();
  return { ...actual, proctoringMonitorService: { ...actual.proctoringMonitorService, bulkAssign: vi.fn() } };
});

const candidates = [
  { id: 'app-1', candidateName: 'Asha Rao', candidateEmail: 'asha@example.com', jobTitle: 'Backend Engineer', status: 'SHORTLISTED' as const },
  { id: 'app-2', candidateName: 'Ben Ito', candidateEmail: 'ben@example.com', jobTitle: 'Backend Engineer', status: 'SHORTLISTED' as const },
];

const template = {
  templateId: 't-1', title: 'Java Screening', status: 'PUBLISHED' as const, totalQuestionCount: 10, totalMarks: 50,
  durationMinutes: 45, hasAssignments: false, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};

const renderModal = (onAssigned = vi.fn()) =>
  render(
    <MemoryRouter>
      <AssignAssessmentModal open applications={candidates} onClose={vi.fn()} onAssigned={onAssigned} />
    </MemoryRouter>,
  );

describe('AssignAssessmentModal', () => {
  beforeEach(() => {
    vi.mocked(assessmentService.listMine).mockReset().mockResolvedValue({ content: [template], page: 0, size: 100, totalElements: 1, totalPages: 1 });
    vi.mocked(proctoringMonitorService.bulkAssign).mockReset();
  });

  it('only offers published assessments and preselects the chosen candidates', async () => {
    renderModal();

    await waitFor(() => expect(screen.getByRole('option', { name: /Java Screening/ })).toBeInTheDocument());
    expect(assessmentService.listMine).toHaveBeenCalledWith(expect.objectContaining({ status: 'PUBLISHED' }));
    expect(screen.getByText('Candidates (2 of 2 selected)')).toBeInTheDocument();
    // A single published assessment is picked automatically.
    expect(screen.getByLabelText('Assessment')).toHaveValue('t-1');
  });

  it('lets the recruiter clear and re-select every candidate with one click', async () => {
    renderModal();
    await waitFor(() => expect(screen.getByLabelText('Assessment')).toHaveValue('t-1'));

    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.getByText('Candidates (0 of 2 selected)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Select all 2' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Select all 2' }));
    expect(screen.getByText('Candidates (2 of 2 selected)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Assign to 2 candidates' })).toBeInTheDocument();
  });

  it('assigns the window as ISO timestamps and shows each candidate’s backend outcome', async () => {
    const onAssigned = vi.fn();
    vi.mocked(proctoringMonitorService.bulkAssign).mockResolvedValue([
      { applicationId: 'app-1', success: true },
      { applicationId: 'app-2', success: false, errorCode: 'NOT_ELIGIBLE', errorMessage: 'The ATS scan for this application has not completed yet' },
    ]);
    renderModal(onAssigned);
    await waitFor(() => expect(screen.getByLabelText('Assessment')).toHaveValue('t-1'));

    fireEvent.change(screen.getByLabelText('Opens'), { target: { value: '2026-10-01T09:00' } });
    fireEvent.change(screen.getByLabelText('Closes'), { target: { value: '2026-10-03T18:00' } });
    fireEvent.change(screen.getByLabelText('Attempts allowed'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Assign to 2 candidates/ }));

    await waitFor(() => expect(screen.getByText(/1 of 2 candidates assigned/)).toBeInTheDocument());
    expect(proctoringMonitorService.bulkAssign).toHaveBeenCalledWith({
      templateId: 't-1',
      applicationIds: ['app-1', 'app-2'],
      scheduledStart: new Date('2026-10-01T09:00').toISOString(),
      expiryTime: new Date('2026-10-03T18:00').toISOString(),
      maxAttempts: 2,
    });
    expect(screen.getByText('The ATS scan for this application has not completed yet')).toBeInTheDocument();
    expect(onAssigned).toHaveBeenCalledTimes(1);
  });

  it('refuses a window that closes before it opens', async () => {
    renderModal();
    await waitFor(() => expect(screen.getByLabelText('Assessment')).toHaveValue('t-1'));

    fireEvent.change(screen.getByLabelText('Opens'), { target: { value: '2026-10-03T09:00' } });
    fireEvent.change(screen.getByLabelText('Closes'), { target: { value: '2026-10-01T09:00' } });
    fireEvent.click(screen.getByRole('button', { name: /Assign to 2 candidates/ }));

    expect(await screen.findByText('The test window must end after it starts.')).toBeInTheDocument();
    expect(proctoringMonitorService.bulkAssign).not.toHaveBeenCalled();
  });
});
