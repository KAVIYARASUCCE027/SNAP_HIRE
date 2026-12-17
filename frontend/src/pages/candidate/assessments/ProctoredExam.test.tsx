import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProctoredExam from './ProctoredExam';
import { assessmentAttemptService } from '../../../api/assessmentAttemptService';
import type { AttemptWorkspace, CandidateAssignment } from '../../../api/assessmentAttemptService';

// Camera and microphone stand-ins with real React state, so turning one on re-renders the page.
const devices = vi.hoisted(() => ({ cameraStart: vi.fn(), micStart: vi.fn() }));
vi.mock('../../../hooks/useWebcam', async () => {
  const { useState } = await import('react');
  return {
    useWebcam: () => {
      const [status, setStatus] = useState<'idle' | 'ready'>('idle');
      return {
        status, stream: null, deviceId: undefined,
        start: async (id?: string) => { devices.cameraStart(id); setStatus('ready'); return true; },
        stop: () => setStatus('idle'),
        capture: () => 'data:image/jpeg;base64,/9j/4AAQ',
        attachVideo: () => undefined,
      };
    },
  };
});
vi.mock('../../../hooks/useMicrophone', async () => {
  const { useState } = await import('react');
  return {
    useMicrophone: () => {
      const [status, setStatus] = useState<'idle' | 'ready'>('idle');
      return {
        status, deviceId: undefined,
        start: async (id?: string) => { devices.micStart(id); setStatus('ready'); return true; },
        stop: () => setStatus('idle'),
        getLevel: () => 0.3,
      };
    },
  };
});
vi.mock('../../../api/assessmentAttemptService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/assessmentAttemptService')>();
  return {
    ...actual,
    assessmentAttemptService: { ...actual.assessmentAttemptService, getAssignment: vi.fn(), startOrResume: vi.fn(), verifyIdentity: vi.fn() },
  };
});

const assignment: CandidateAssignment = {
  assignmentId: 'as-1', templateId: 't-1', templateTitle: 'Java Screening', jobId: 'job-1', jobTitle: 'Backend Engineer',
  applicationId: 'app-1', status: 'AVAILABLE', scheduledStart: '2026-11-25T09:00:00Z', expiryTime: '2026-12-25T09:00:00Z',
  maxAttempts: 1, attemptsUsed: 0, resultReleased: false, durationMinutes: 30, questionCount: 10, createdAt: '2026-11-24T09:00:00Z',
};

const workspace = {
  attemptId: 'att-1', assignmentId: 'as-1', templateTitle: 'Java Screening', status: 'NOT_STARTED',
  attemptNumber: 1, maxAttempts: 1, durationMinutes: 30, consentGiven: true, verificationCompleted: false,
  serverTime: '2026-11-25T10:00:00Z', totalQuestions: 10, answers: {}, questions: [],
  proctoring: { frameIntervalSeconds: 5, identityVerificationAvailable: true },
} as unknown as AttemptWorkspace;

const openExamPage = async () => {
  render(
    <MemoryRouter initialEntries={['/candidate/assessments/as-1/exam']}>
      <Routes><Route path="/candidate/assessments/:assignmentId/exam" element={<ProctoredExam />} /></Routes>
    </MemoryRouter>,
  );
  await screen.findByText('Before you start');
};

const agreeAndTurnOnDevices = async () => {
  fireEvent.click(screen.getByRole('checkbox'));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Turn on camera & microphone/ })); });
};

describe('ProctoredExam device check', () => {
  beforeEach(() => {
    devices.cameraStart.mockReset();
    devices.micStart.mockReset();
    vi.mocked(assessmentAttemptService.getAssignment).mockReset().mockResolvedValue(assignment);
    vi.mocked(assessmentAttemptService.startOrResume).mockReset().mockResolvedValue(workspace);
    vi.mocked(assessmentAttemptService.verifyIdentity).mockReset();
  });

  it('needs the camera and the microphone on before the identity photo, each with its own switch', async () => {
    await openExamPage();

    // Nothing can be turned on before agreeing to be proctored.
    expect(screen.getByRole('button', { name: 'Turn on camera' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Turn on microphone' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Take verification photo/ })).not.toBeInTheDocument();

    await agreeAndTurnOnDevices();

    expect(devices.cameraStart).toHaveBeenCalledTimes(1);
    expect(devices.micStart).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Say something — the bar should move.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Take verification photo/ })).toBeInTheDocument();

    // Turning the microphone off puts the photo step out of reach again.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Turn off microphone' })); });
    expect(screen.queryByRole('button', { name: /Take verification photo/ })).not.toBeInTheDocument();
    expect(screen.getByText('Turn on your camera and microphone to continue.')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Turn on microphone' })); });
    expect(screen.getByRole('button', { name: /Take verification photo/ })).toBeInTheDocument();
  });

  it('explains a photo-verification outage and that the timer has not started', async () => {
    vi.mocked(assessmentAttemptService.verifyIdentity).mockRejectedValue(Object.assign(new Error('Request failed with status code 503'), {
      isAxiosError: true, response: { status: 503, data: { message: 'Proctoring analysis is temporarily unavailable' } },
    }));
    await openExamPage();
    await agreeAndTurnOnDevices();

    fireEvent.click(screen.getByRole('button', { name: /Take verification photo/ }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Use this photo' })); });

    expect(await screen.findByText(/Photo verification is temporarily unavailable. Your timer hasn't started/)).toBeInTheDocument();
  });
});
