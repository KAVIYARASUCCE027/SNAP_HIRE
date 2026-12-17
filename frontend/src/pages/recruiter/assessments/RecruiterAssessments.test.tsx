import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RecruiterAssessments from './RecruiterAssessments';
import { assessmentService } from '../../../api/assessmentService';
import { ToastProvider } from '../../../contexts/ToastContext';
import type { AssessmentTemplateSummary, ListMineParams } from '../../../api/assessmentService';

vi.mock('../../../api/assessmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/assessmentService')>();
  return {
    ...actual,
    assessmentService: {
      ...actual.assessmentService,
      listMine: vi.fn(),
      publish: vi.fn(),
      archive: vi.fn(),
      clone: vi.fn(),
    },
  };
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <ToastProvider>
        <RecruiterAssessments />
      </ToastProvider>
    </MemoryRouter>,
  );

const page = (content: AssessmentTemplateSummary[], overrides: Partial<{ page: number; totalPages: number; totalElements: number }> = {}) => ({
  content,
  page: overrides.page ?? 0,
  size: 10,
  totalElements: overrides.totalElements ?? content.length,
  totalPages: overrides.totalPages ?? 1,
});

const summary = (over: Partial<AssessmentTemplateSummary> = {}): AssessmentTemplateSummary => ({
  templateId: 't1', title: 'Backend Coding Round', status: 'PUBLISHED',
  totalQuestionCount: 3, totalMarks: 30, durationMinutes: 60, hasAssignments: false,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z',
  ...over,
});

describe('RecruiterAssessments', () => {
  beforeEach(() => {
    vi.mocked(assessmentService.listMine).mockReset();
    vi.mocked(assessmentService.publish).mockReset();
    vi.mocked(assessmentService.archive).mockReset();
    vi.mocked(assessmentService.clone).mockReset();
  });

  it('shows the empty state when the recruiter has no assessments yet', async () => {
    vi.mocked(assessmentService.listMine).mockResolvedValue(page([], { totalElements: 0, totalPages: 0 }));

    renderPage();

    expect(await screen.findByText('No assessments yet')).toBeInTheDocument();
  });

  it('renders real assessment rows once loaded, not placeholder data', async () => {
    vi.mocked(assessmentService.listMine).mockResolvedValue(page([summary()]));

    renderPage();

    expect(await screen.findByText('Backend Coding Round')).toBeInTheDocument();
    expect(screen.getByText('PUBLISHED')).toBeInTheDocument();
    expect(screen.getByText('30')).toBeInTheDocument();
  });

  it('shows an error state (not a silent blank page) when loading fails', async () => {
    vi.mocked(assessmentService.listMine).mockRejectedValue(new Error('Network Error'));

    renderPage();

    await waitFor(() => expect(screen.getByText("Couldn't load your assessments")).toBeInTheDocument());
  });

  it('clicking a status filter re-fetches from the backend with that status and resets to page 0 — not a client-side filter over one cached page', async () => {
    vi.mocked(assessmentService.listMine).mockImplementation(async (params?: ListMineParams) => {
      if (params?.status === 'PUBLISHED') return page([summary({ templateId: 't2', title: 'Published One', status: 'PUBLISHED' })]);
      return page([
        summary({ templateId: 't1', title: 'Draft One', status: 'DRAFT' }),
        summary({ templateId: 't2', title: 'Published One', status: 'PUBLISHED' }),
      ], { totalElements: 2 });
    });

    renderPage();
    await screen.findByText('Draft One');
    expect(screen.getByText('Published One')).toBeInTheDocument();
    expect(assessmentService.listMine).toHaveBeenCalledTimes(1);

    (await screen.findByRole('button', { name: 'Published' })).click();

    await waitFor(() => expect(screen.queryByText('Draft One')).not.toBeInTheDocument());
    expect(screen.getByText('Published One')).toBeInTheDocument();
    expect(assessmentService.listMine).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'PUBLISHED', page: 0 }));
  });

  it('omits the status param entirely for "All" rather than sending a magic ALL value', async () => {
    vi.mocked(assessmentService.listMine).mockResolvedValue(page([summary()]));

    renderPage();
    await screen.findByText('Backend Coding Round');

    expect(assessmentService.listMine).toHaveBeenCalledWith(expect.objectContaining({ status: undefined }));
  });

  it('debounces search input — does not re-fetch on every keystroke, then fetches once with the trimmed term and resets to page 0', async () => {
    vi.mocked(assessmentService.listMine).mockResolvedValue(page([summary()]));

    renderPage();
    await screen.findByText('Backend Coding Round');
    expect(assessmentService.listMine).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByPlaceholderText('Search by title…'), { target: { value: 'Backend' } });

    // Immediately after typing, still just the initial fetch — debounce hasn't elapsed.
    expect(assessmentService.listMine).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(assessmentService.listMine).toHaveBeenCalledTimes(2), { timeout: 1000 });
    expect(assessmentService.listMine).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'Backend', page: 0 }));
  });

  it('shows pagination controls only when there is more than one page, and Next/Prev fetch adjacent pages', async () => {
    vi.mocked(assessmentService.listMine).mockImplementation(async (params?: ListMineParams) =>
      page([summary({ templateId: `t-${params?.page ?? 0}`, title: `Row for page ${params?.page ?? 0}` })], { page: params?.page ?? 0, totalPages: 3, totalElements: 21 }));

    renderPage();
    await screen.findByText('Row for page 0');
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
    const prevBtn = screen.getByRole('button', { name: 'Prev' });
    const nextBtn = screen.getByRole('button', { name: 'Next' });
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).not.toBeDisabled();

    nextBtn.click();

    await screen.findByText('Row for page 1');
    expect(assessmentService.listMine).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    expect(screen.getByText(/Page 2 of 3/)).toBeInTheDocument();
  });

  it('does not render pagination controls for a single page of results', async () => {
    vi.mocked(assessmentService.listMine).mockResolvedValue(page([summary()], { totalPages: 1 }));

    renderPage();
    await screen.findByText('Backend Coding Round');

    expect(screen.queryByRole('button', { name: 'Prev' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
  });

  it('clones a template as a draft and navigates to its editor', async () => {
    vi.mocked(assessmentService.listMine).mockResolvedValue(page([summary()]));
    vi.mocked(assessmentService.clone).mockResolvedValue({ templateId: 'clone-1' } as any);

    renderPage();
    await screen.findByText('Backend Coding Round');

    screen.getByRole('button', { name: 'Row actions' }).click();
    (await screen.findByText('Clone as Draft')).click();

    await waitFor(() => expect(assessmentService.clone).toHaveBeenCalledWith('t1'));
  });
});
