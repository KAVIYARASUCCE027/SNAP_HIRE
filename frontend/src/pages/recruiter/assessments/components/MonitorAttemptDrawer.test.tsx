import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import MonitorAttemptDrawer from './MonitorAttemptDrawer';
import { proctoringMonitorService, type MonitorAttemptDetail } from '../../../../api/proctoringMonitorService';
import { ToastProvider } from '../../../../contexts/ToastContext';

vi.mock('../../../../api/proctoringMonitorService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../api/proctoringMonitorService')>();
  return {
    ...actual,
    proctoringMonitorService: {
      ...actual.proctoringMonitorService,
      attemptDetail: vi.fn(),
      latestSnapshot: vi.fn(),
      evidence: vi.fn(),
    },
  };
});

const detail = (over: { lastFrameAt?: string; referenceEvidenceId?: string } = {}): MonitorAttemptDetail => ({
  templateId: 't-1',
  templateTitle: 'React Coding Round',
  totalMarks: 12,
  referenceEvidenceId: over.referenceEvidenceId,
  events: [],
  questionReviews: [],
  candidate: {
    assignmentId: 'as-1', applicationId: 'app-1', candidateId: 'c-1', candidateName: 'Ananya Rao',
    assignmentStatus: 'IN_PROGRESS', scheduledStart: '2026-11-22T14:00:00Z', expiryTime: '2026-11-23T14:00:00Z',
    attemptsUsed: 1, maxAttempts: 1,
    attempt: { attemptId: 'att-1', attemptNumber: 1, status: 'SUBMITTED', answeredCount: 0, totalQuestions: 2 },
    proctoring: {
      verificationCompleted: true, identityVerificationAvailable: false, feedStatus: 'OFFLINE',
      lastFrameAt: over.lastFrameAt, framesAnalyzed: 0, violationCount: 0, riskScore: 0, riskLevel: 'LOW', violationCounts: {},
    },
  },
});

const renderDrawer = () =>
  render(<ToastProvider><MonitorAttemptDrawer attemptId="att-1" onClose={vi.fn()} onChanged={vi.fn()} /></ToastProvider>);

describe('MonitorAttemptDrawer', () => {
  beforeEach(() => {
    vi.mocked(proctoringMonitorService.attemptDetail).mockReset();
    vi.mocked(proctoringMonitorService.latestSnapshot).mockReset();
    vi.mocked(proctoringMonitorService.evidence).mockReset();
  });

  it('says the pictures are loading while they are on their way, not that there are none', async () => {
    vi.mocked(proctoringMonitorService.attemptDetail).mockResolvedValue(
      detail({ lastFrameAt: '2026-11-22T14:10:00Z', referenceEvidenceId: 'ref-1' }));
    vi.mocked(proctoringMonitorService.latestSnapshot).mockReturnValue(new Promise(() => undefined));
    vi.mocked(proctoringMonitorService.evidence).mockReturnValue(new Promise(() => undefined));

    renderDrawer();

    expect(await screen.findByText('Loading the latest frame…')).toBeInTheDocument();
    expect(screen.getByText('Loading the verification photo…')).toBeInTheDocument();
    expect(screen.queryByText('No webcam frames yet')).not.toBeInTheDocument();
  });

  it('says when a picture could not be loaded', async () => {
    vi.mocked(proctoringMonitorService.attemptDetail).mockResolvedValue(
      detail({ lastFrameAt: '2026-11-22T14:10:00Z', referenceEvidenceId: 'ref-1' }));
    vi.mocked(proctoringMonitorService.latestSnapshot).mockRejectedValue(new Error('offline'));
    vi.mocked(proctoringMonitorService.evidence).mockRejectedValue(new Error('offline'));

    renderDrawer();

    expect(await screen.findByText("Couldn't load the latest frame")).toBeInTheDocument();
    expect(await screen.findByText("Couldn't load the verification photo")).toBeInTheDocument();
  });

  it('says so when there is nothing to show yet', async () => {
    vi.mocked(proctoringMonitorService.attemptDetail).mockResolvedValue(detail());

    renderDrawer();

    expect(await screen.findByText('No webcam frames yet')).toBeInTheDocument();
    expect(screen.getByText('No verification photo')).toBeInTheDocument();
  });
});
