import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ExamWorkspace from './ExamWorkspace';
import { assessmentAttemptService } from '../../../../api/assessmentAttemptService';
import type { AttemptWorkspace } from '../../../../api/assessmentAttemptService';
import type { Webcam } from '../../../../hooks/useWebcam';
import type { Microphone } from '../../../../hooks/useMicrophone';

vi.mock('../../../../api/assessmentAttemptService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../api/assessmentAttemptService')>();
  return {
    ...actual,
    assessmentAttemptService: {
      ...actual.assessmentAttemptService,
      saveAnswer: vi.fn(),
      sendFrame: vi.fn(),
      reportEvent: vi.fn(),
      submit: vi.fn(),
      getWorkspace: vi.fn(),
    },
  };
});

const FRAME = 'data:image/jpeg;base64,/9j/4AAQ';

const workspace: AttemptWorkspace = {
  attemptId: 'att-1',
  assignmentId: 'as-1',
  templateTitle: 'Java Screening',
  status: 'ACTIVE',
  attemptNumber: 1,
  maxAttempts: 1,
  durationMinutes: 30,
  consentGiven: true,
  verificationCompleted: true,
  remainingSeconds: 1800,
  serverTime: '2026-09-14T10:00:00Z',
  totalQuestions: 1,
  answers: {},
  proctoring: { frameIntervalSeconds: 5, identityVerificationAvailable: true },
  questions: [{
    sectionId: 's-1',
    sectionTitle: 'Java basics',
    question: {
      questionId: 'q-1', type: 'SINGLE_CHOICE', order: 0, title: 'Which keyword prevents inheritance?',
      marks: 2, negativeMarks: 0, tags: [],
      options: [{ optionId: 'o-1', text: 'static', order: 0 }, { optionId: 'o-2', text: 'final', order: 1 }],
    },
  }],
};

const camera = (): Webcam => ({
  status: 'ready',
  stream: null,
  deviceId: undefined,
  start: vi.fn().mockResolvedValue(true),
  stop: vi.fn(),
  capture: vi.fn().mockReturnValue(FRAME),
  attachVideo: vi.fn(),
});

/** A microphone that is on and hears `level` (0-1) — or the levels a test feeds it one sample at a time. */
const microphone = (level: number | (() => number) = 0.05): Microphone => ({
  status: 'ready',
  deviceId: undefined,
  start: vi.fn().mockResolvedValue(true),
  stop: vi.fn(),
  getLevel: vi.fn(typeof level === 'function' ? level : () => level),
});

const activeFeedback = { attemptStatus: 'ACTIVE' as const, remainingSeconds: 1790, terminated: false, violations: [], recruiterWarnings: [] };

describe('ExamWorkspace', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.values(assessmentAttemptService).forEach(fn => vi.isMockFunction(fn) && fn.mockReset());
    vi.mocked(assessmentAttemptService.saveAnswer).mockResolvedValue({ questionId: 'q-1', savedAt: '2026-09-14T10:00:01Z', remainingSeconds: 1799 });
    vi.mocked(assessmentAttemptService.reportEvent).mockResolvedValue(activeFeedback);
    vi.mocked(assessmentAttemptService.sendFrame).mockResolvedValue(activeFeedback);
  });
  afterEach(() => vi.useRealTimers());

  it('saves a choice immediately with the selected option', async () => {
    render(<ExamWorkspace workspace={workspace} camera={camera()} microphone={microphone()} onFinished={vi.fn()} />);

    await act(async () => { fireEvent.click(screen.getByLabelText('final')); });

    expect(assessmentAttemptService.saveAnswer).toHaveBeenCalledWith('att-1', expect.objectContaining({ questionId: 'q-1', selectedOptionIds: ['o-2'] }));
  });

  it('uploads a webcam frame on the proctoring interval and shows what the AI flagged', async () => {
    vi.mocked(assessmentAttemptService.sendFrame).mockResolvedValue({
      ...activeFeedback,
      violations: [{ type: 'PHONE_DETECTED', severity: 'HIGH', message: 'A mobile phone was detected in the camera view.' }],
      recruiterWarnings: ['Please put your phone away.'],
    });
    const cam = camera();
    render(<ExamWorkspace workspace={workspace} camera={cam} microphone={microphone()} onFinished={vi.fn()} />);

    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });

    expect(cam.capture).toHaveBeenCalled();
    expect(assessmentAttemptService.sendFrame).toHaveBeenCalledWith('att-1', FRAME);
    expect(screen.getByText('A mobile phone was detected in the camera view.')).toBeInTheDocument();
    expect(screen.getByText('Please put your phone away.')).toBeInTheDocument();
  });

  it('ends the exam when the server reports the attempt was terminated', async () => {
    vi.mocked(assessmentAttemptService.sendFrame).mockResolvedValue({
      attemptStatus: 'TERMINATED', terminated: true, terminationReason: 'Terminated by recruiter: second person in the room',
      violations: [], recruiterWarnings: [],
    });
    const onFinished = vi.fn();
    render(<ExamWorkspace workspace={workspace} camera={camera()} microphone={microphone()} onFinished={onFinished} />);

    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });

    expect(onFinished).toHaveBeenCalledWith({ status: 'TERMINATED', terminationReason: 'Terminated by recruiter: second person in the room' });
    expect(assessmentAttemptService.submit).not.toHaveBeenCalled();
  });

  it('reports a tab switch and blocks copy/paste', async () => {
    render(<ExamWorkspace workspace={workspace} camera={camera()} microphone={microphone()} onFinished={vi.fn()} />);

    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });

    const paste = new Event('paste', { cancelable: true });
    await act(async () => { document.dispatchEvent(paste); });

    expect(assessmentAttemptService.reportEvent).toHaveBeenCalledWith('att-1', 'TAB_SWITCH', undefined);
    expect(assessmentAttemptService.reportEvent).toHaveBeenCalledWith('att-1', 'COPY_PASTE', 'paste');
    expect(paste.defaultPrevented).toBe(true);
  });

  it('records a tab switch once, although the window blurs just before the page turns hidden', async () => {
    render(<ExamWorkspace workspace={workspace} camera={camera()} microphone={microphone()} onFinished={vi.fn()} />);

    // What a real browser does on a tab switch: blur while still visible, then visibilitychange.
    await act(async () => { window.dispatchEvent(new Event('blur')); });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(1000);
    });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });

    expect(assessmentAttemptService.reportEvent).toHaveBeenCalledTimes(1);
    expect(assessmentAttemptService.reportEvent).toHaveBeenCalledWith('att-1', 'TAB_SWITCH', undefined);
  });

  it('reports focus moving to another window while the exam stays visible', async () => {
    render(<ExamWorkspace workspace={workspace} camera={camera()} microphone={microphone()} onFinished={vi.fn()} />);

    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(assessmentAttemptService.reportEvent).toHaveBeenCalledWith('att-1', 'WINDOW_BLUR', undefined);
  });

  it('tells the recruiter why the camera went off, in words', async () => {
    render(<ExamWorkspace workspace={workspace} camera={{ ...camera(), status: 'denied' }} microphone={microphone()} onFinished={vi.fn()} />);

    await act(async () => { await vi.advanceTimersByTimeAsync(0); });

    expect(assessmentAttemptService.reportEvent).toHaveBeenCalledWith('att-1', 'CAMERA_UNAVAILABLE', 'camera permission was blocked');
    expect(screen.getByText('Your camera is off')).toBeInTheDocument();
  });

  it('flags sustained talking once, with a reminder, and not again within the cooldown', async () => {
    render(<ExamWorkspace workspace={workspace} camera={camera()} microphone={microphone(0.7)} onFinished={vi.fn()} />);

    await act(async () => { await vi.advanceTimersByTimeAsync(3200); });

    expect(assessmentAttemptService.reportEvent).toHaveBeenCalledWith('att-1', 'NOISE_DETECTED', 'about 3 seconds');
    expect(screen.getByText(/Your microphone picked up talking or noise/)).toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(vi.mocked(assessmentAttemptService.reportEvent).mock.calls.filter(c => c[1] === 'NOISE_DETECTED')).toHaveLength(1);
  });

  it('ignores short bursts (typing, a cough) and a quiet hum', async () => {
    // A quiet room with a sound every fourth sample, then a constant low hum.
    let sample = 0;
    const levels = () => (++sample < 60 ? (sample % 4 === 0 ? 0.8 : 0.1) : 0.4);
    render(<ExamWorkspace workspace={workspace} camera={camera()} microphone={microphone(levels)} onFinished={vi.fn()} />);

    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });

    expect(assessmentAttemptService.reportEvent).not.toHaveBeenCalledWith('att-1', 'NOISE_DETECTED', expect.anything());
  });

  it('stops counting a steady sound once it has become the background of the room', async () => {
    render(<ExamWorkspace workspace={workspace} camera={camera()} microphone={microphone(0.6)} onFinished={vi.fn()} />);
    const noiseFlags = () => vi.mocked(assessmentAttemptService.reportEvent).mock.calls.filter(c => c[1] === 'NOISE_DETECTED').length;

    await act(async () => { await vi.advanceTimersByTimeAsync(70000); });
    const early = noiseFlags();
    await act(async () => { await vi.advanceTimersByTimeAsync(120000); });

    expect(early).toBeGreaterThanOrEqual(1); // new and loud: flagged at first
    expect(noiseFlags()).toBe(early); // then it is just how the room sounds
  });

  it('blocks the exam and tells the recruiter when the microphone goes off', async () => {
    const mic = { ...microphone(), status: 'ended' as const };
    render(<ExamWorkspace workspace={workspace} camera={camera()} microphone={mic} onFinished={vi.fn()} />);

    await act(async () => { await vi.advanceTimersByTimeAsync(0); });

    expect(assessmentAttemptService.reportEvent).toHaveBeenCalledWith('att-1', 'MICROPHONE_UNAVAILABLE', undefined);
    expect(screen.getByText('Your microphone is off')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Turn microphone on' })); });
    expect(mic.start).toHaveBeenCalled();
  });
});
