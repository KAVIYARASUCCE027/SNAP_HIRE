import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Camera, ChevronLeft, ChevronRight, Clock, Maximize, MessageSquareWarning, Mic, MicOff, Send, ShieldCheck, X,
} from 'lucide-react';
import { assessmentAttemptService } from '../../../../api/assessmentAttemptService';
import type {
  AttemptSubmission, AttemptWorkspace, BrowserEventType, CandidateAnswer, CodeRunResult, ProctoringFeedback, ProctoringSeverity,
} from '../../../../api/assessmentAttemptService';
import { getErrorMessage } from '../../../../api/client';
import ConfirmDialog from '../../../../components/ui/ConfirmDialog';
import type { Webcam, WebcamStatus } from '../../../../hooks/useWebcam';
import type { Microphone, MicrophoneStatus } from '../../../../hooks/useMicrophone';
import { formatClock } from '../../../../utils/proctoringFormat';
import ExamQuestionView from './ExamQuestionView';
import MicLevelMeter from './MicLevelMeter';

interface Props {
  workspace: AttemptWorkspace;
  camera: Webcam;
  microphone: Microphone;
  onFinished: (result: { submission?: AttemptSubmission; status: AttemptWorkspace['status']; terminationReason?: string }) => void;
}

type SaveState = 'saving' | 'saved' | 'error';
interface Notice { id: number; message: string; severity: ProctoringSeverity | 'RECRUITER'; sticky: boolean }

const TEXT_SAVE_DEBOUNCE_MS = 900;
const NOTICE_TTL_MS = 6000;
/**
 * Switching tabs or minimising fires the window's blur a moment before the page turns hidden, so a
 * blur only counts as "focus lost" if the page is still visible this long afterwards — otherwise
 * one tab switch would be recorded twice (as WINDOW_BLUR and TAB_SWITCH) on the recruiter's monitor.
 */
const BLUR_SETTLE_MS = 400;
/** Why the camera went off, as the recruiter's timeline shows it (a camera that just stopped needs no detail). */
const CAMERA_LOSS_DETAIL: Partial<Record<WebcamStatus, string>> = {
  denied: 'camera permission was blocked',
  unavailable: 'no camera could be found',
};
const MIC_LOSS_DETAIL: Partial<Record<MicrophoneStatus, string>> = {
  denied: 'microphone permission was blocked',
  unavailable: 'no microphone could be found',
};

/*
 * Sustained talking or noise. The microphone's loudness (0-1, see useMicrophone) is sampled every
 * NOISE_SAMPLE_MS; when most of the last few seconds were loud, the recruiter's timeline gets one
 * NOISE_DETECTED and the candidate a reminder. Most of a window has to be loud, so a cough, a door or
 * typing (short bursts) doesn't count — talking does. Nothing is recorded: only the level is used.
 */
const NOISE_SAMPLE_MS = 200;
const NOISE_WINDOW_SAMPLES = 15; // 3 seconds
const NOISE_LOUD_SAMPLES = 11; // about three quarters of them
/** Loud = at least this (normal speech reads about 0.5-0.8, a quiet room 0-0.2)… */
const NOISE_MIN_LEVEL = 0.45;
/** …and this far above the room's own background, so a steady fan or traffic is not "talking". */
const NOISE_ABOVE_BACKGROUND = 0.2;
/** How quickly the background estimate follows a louder room, per sample; a quieter one is followed at once. */
const BACKGROUND_RISE = 0.005;
/** At most one flag per this long, however long the noise goes on. */
const NOISE_REPORT_COOLDOWN_MS = 30_000;

const isAnswered = (type: string, a?: CandidateAnswer) => {
  if (!a) return false;
  if (type === 'SINGLE_CHOICE' || type === 'MULTIPLE_SELECT') return (a.selectedOptionIds?.length ?? 0) > 0;
  if (type === 'DESCRIPTIVE') return !!a.textAnswer?.trim();
  return !!a.code?.trim();
};

/**
 * The running exam. The server owns the clock and the attempt status — this component only counts
 * down from the last `remainingSeconds` it was given and re-syncs on every proctoring round trip.
 *
 * Proctoring here is the browser half of the AI-Proctoring-System: a webcam still goes to the
 * backend every `frameIntervalSeconds` for the YOLO / face-mesh / face-recognition checks, and tab
 * switches, focus loss, leaving full screen, copy/paste, camera or microphone loss and sustained
 * talking or noise are reported as they happen.
 */
const ExamWorkspace: React.FC<Props> = ({ workspace, camera, microphone, onFinished }) => {
  const { attemptId, questions, proctoring } = workspace;
  // The hooks return a new object each render; only their members are stable.
  const { capture, status: cameraStatus, attachVideo, start: startCamera } = camera;
  const { status: micStatus, getLevel, start: startMic } = microphone;
  const [answers, setAnswers] = useState<Record<string, CandidateAnswer>>(workspace.answers ?? {});
  const [codeSubmissions, setCodeSubmissions] = useState<Record<string, CodeRunResult>>(workspace.codeSubmissions ?? {});
  const [saveStates, setSaveStates] = useState<Record<string, SaveState>>({});
  const [current, setCurrent] = useState(0);
  const [remaining, setRemaining] = useState(workspace.remainingSeconds ?? 0);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fullscreenLost, setFullscreenLost] = useState(false);
  const [lastCheckOk, setLastCheckOk] = useState(true);

  /** performance.now() timestamp at which the server says time runs out; set on mount, re-synced by every response. */
  const endAtRef = useRef<number | null>(null);
  const finishedRef = useRef(false);
  /** Written synchronously by updateAnswer — the only place answers change. */
  const answersRef = useRef(answers);
  const saveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const inFlightSaves = useRef<Set<Promise<unknown>>>(new Set());
  const noticeId = useRef(0);
  const recentNoticeAt = useRef<Record<string, number>>({});
  const frameInFlight = useRef(false);
  const wasFullscreen = useRef(!!document.fullscreenElement);

  const pushNotice = useCallback((message: string, severity: Notice['severity'], sticky = false) => {
    // Same message within the TTL is shown once, not stacked every frame.
    const now = Date.now();
    if (!sticky && now - (recentNoticeAt.current[message] ?? 0) < NOTICE_TTL_MS) return;
    recentNoticeAt.current[message] = now;
    const id = ++noticeId.current;
    setNotices(prev => [...prev.slice(-3), { id, message, severity, sticky }]);
    if (!sticky) setTimeout(() => setNotices(prev => prev.filter(n => n.id !== id)), NOTICE_TTL_MS);
  }, []);

  /** A save or code run was refused with 409: the attempt ended server-side — find out how. */
  const checkEnded = useCallback(() => {
    assessmentAttemptService.getWorkspace(attemptId)
      .then(ws => ws.status !== 'ACTIVE' && onFinished({ status: ws.status, terminationReason: ws.terminationReason }))
      .catch(() => undefined);
  }, [attemptId, onFinished]);

  // ---- answers: optimistic local state, per-question debounced autosave ----
  const persist = useCallback((questionId: string) => {
    const answer = answersRef.current[questionId];
    if (!answer || finishedRef.current) return;
    setSaveStates(prev => ({ ...prev, [questionId]: 'saving' }));
    const request = assessmentAttemptService.saveAnswer(attemptId, { questionId, ...answer })
      .then(res => {
        endAtRef.current = performance.now() + res.remainingSeconds * 1000;
        setSaveStates(prev => ({ ...prev, [questionId]: 'saved' }));
      })
      .catch(err => {
        setSaveStates(prev => ({ ...prev, [questionId]: 'error' }));
        if (err?.response?.status === 409) {
          checkEnded();
        } else {
          pushNotice('Your last answer could not be saved — check your connection. It will be retried on your next change.', 'MEDIUM');
        }
      })
      .finally(() => inFlightSaves.current.delete(request));
    inFlightSaves.current.add(request);
  }, [attemptId, checkEnded, pushNotice]);

  const finish = useCallback(async (reason: 'submit' | 'server', feedback?: ProctoringFeedback) => {
    if (finishedRef.current) return;
    if (reason === 'submit') {
      // Edits still waiting out their debounce are saved first: the final answers are what's scored,
      // and code is judged as it stands when the assessment ends.
      Object.entries(saveTimers.current).forEach(([questionId, timer]) => {
        clearTimeout(timer);
        persist(questionId);
      });
      saveTimers.current = {};
    }
    finishedRef.current = true;
    Object.values(saveTimers.current).forEach(clearTimeout);
    if (reason === 'server' && feedback) {
      onFinished({ status: feedback.attemptStatus, terminationReason: feedback.terminationReason });
      return;
    }
    try {
      await Promise.allSettled([...inFlightSaves.current]);
      const submission = await assessmentAttemptService.submit(attemptId);
      onFinished({ submission, status: submission.status, terminationReason: submission.terminationReason });
    } catch (err) {
      finishedRef.current = false;
      pushNotice(getErrorMessage(err), 'HIGH', true);
    }
  }, [attemptId, onFinished, persist, pushNotice]);

  const handleFeedback = useCallback((feedback: ProctoringFeedback, source: 'frame' | 'event') => {
    if (feedback.remainingSeconds != null) {
      endAtRef.current = performance.now() + feedback.remainingSeconds * 1000;
    }
    if (feedback.attemptStatus !== 'ACTIVE') {
      finish('server', feedback);
      return;
    }
    feedback.violations.forEach(v => pushNotice(v.message, v.severity));
    feedback.recruiterWarnings.forEach(w => pushNotice(w, 'RECRUITER', true));
    // Browser-event responses never carry AI detections, so only a frame result may clear the flag.
    if (source === 'frame') setLastCheckOk(feedback.violations.every(v => v.severity === 'LOW'));
  }, [finish, pushNotice]);

  const report = useCallback((type: BrowserEventType, detail?: string) => {
    if (finishedRef.current) return;
    assessmentAttemptService.reportEvent(attemptId, type, detail).then(fb => handleFeedback(fb, 'event')).catch(() => undefined);
  }, [attemptId, handleFeedback]);

  const updateAnswer = useCallback((questionId: string, patch: Partial<CandidateAnswer>, immediate: boolean) => {
    const next: CandidateAnswer = { ...(answersRef.current[questionId] ?? { selectedOptionIds: [] }), ...patch };
    // Update the ref synchronously so a save fired before React re-renders sends this exact answer.
    answersRef.current = { ...answersRef.current, [questionId]: next };
    setAnswers(prev => ({ ...prev, [questionId]: next }));
    clearTimeout(saveTimers.current[questionId]);
    if (immediate) {
      persist(questionId);
    } else {
      setSaveStates(prev => ({ ...prev, [questionId]: 'saving' }));
      saveTimers.current[questionId] = setTimeout(() => persist(questionId), TEXT_SAVE_DEBOUNCE_MS);
    }
  }, [persist]);

  // ---- server-synced countdown ----
  useEffect(() => {
    if (endAtRef.current === null) endAtRef.current = performance.now() + (workspace.remainingSeconds ?? 0) * 1000;
    const tick = setInterval(() => {
      const secondsLeft = Math.max(0, Math.round(((endAtRef.current ?? 0) - performance.now()) / 1000));
      setRemaining(secondsLeft);
      if (secondsLeft === 0) finish('submit');
    }, 500);
    return () => clearInterval(tick);
  }, [finish, workspace.remainingSeconds]);

  // ---- AI proctoring: webcam still every frameIntervalSeconds ----
  useEffect(() => {
    const interval = setInterval(() => {
      if (frameInFlight.current || finishedRef.current) return;
      const image = capture();
      if (!image) return;
      frameInFlight.current = true;
      assessmentAttemptService.sendFrame(attemptId, image)
        .then(fb => handleFeedback(fb, 'frame'))
        .catch(() => undefined) // a missed frame shows up as a stale feed on the recruiter's monitor
        .finally(() => { frameInFlight.current = false; });
    }, Math.max(2, proctoring.frameIntervalSeconds) * 1000);
    return () => clearInterval(interval);
  }, [attemptId, capture, handleFeedback, proctoring.frameIntervalSeconds]);

  // ---- browser proctoring signals ----
  useEffect(() => {
    let blurTimer: ReturnType<typeof setTimeout> | undefined;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        clearTimeout(blurTimer); // the blur just before this was part of the same tab switch
        report('TAB_SWITCH');
      }
    };
    const onBlur = () => {
      if (document.visibilityState !== 'visible') return;
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (document.visibilityState === 'visible') report('WINDOW_BLUR');
      }, BLUR_SETTLE_MS);
    };
    const onFullscreen = () => {
      if (document.fullscreenElement) {
        wasFullscreen.current = true;
        setFullscreenLost(false);
      } else if (wasFullscreen.current && !finishedRef.current) {
        setFullscreenLost(true);
        report('FULLSCREEN_EXIT');
      }
    };
    const onClipboard = (e: ClipboardEvent) => { e.preventDefault(); report('COPY_PASTE', e.type); };
    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onBeforeUnload = (e: BeforeUnloadEvent) => { if (!finishedRef.current) e.preventDefault(); };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('copy', onClipboard);
    document.addEventListener('cut', onClipboard);
    document.addEventListener('paste', onClipboard);
    document.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      clearTimeout(blurTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('copy', onClipboard);
      document.removeEventListener('cut', onClipboard);
      document.removeEventListener('paste', onClipboard);
      document.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [report]);

  const cameraLost = cameraStatus === 'ended' || cameraStatus === 'denied' || cameraStatus === 'unavailable';
  useEffect(() => {
    if (cameraLost) report('CAMERA_UNAVAILABLE', CAMERA_LOSS_DETAIL[cameraStatus]);
  }, [cameraLost, cameraStatus, report]);

  const micLost = micStatus === 'ended' || micStatus === 'denied' || micStatus === 'unavailable';
  useEffect(() => {
    if (micLost) report('MICROPHONE_UNAVAILABLE', MIC_LOSS_DETAIL[micStatus]);
  }, [micLost, micStatus, report]);

  // ---- microphone: sustained talking or noise ----
  useEffect(() => {
    if (micLost) return;
    const loud: boolean[] = [];
    // Start from a quiet room: taking the first reading as the background would make talking that
    // is already going on when the exam opens count as "the room" and never be flagged.
    let background = 0;
    let lastReportAt = -Infinity;
    const interval = setInterval(() => {
      if (finishedRef.current) return;
      const level = getLevel();
      background = level < background ? level : background + (level - background) * BACKGROUND_RISE;
      loud.push(level >= Math.max(NOISE_MIN_LEVEL, background + NOISE_ABOVE_BACKGROUND));
      if (loud.length > NOISE_WINDOW_SAMPLES) loud.shift();
      const now = Date.now();
      if (loud.length === NOISE_WINDOW_SAMPLES && loud.filter(Boolean).length >= NOISE_LOUD_SAMPLES
          && now - lastReportAt >= NOISE_REPORT_COOLDOWN_MS) {
        lastReportAt = now;
        loud.length = 0;
        report('NOISE_DETECTED', `about ${(NOISE_WINDOW_SAMPLES * NOISE_SAMPLE_MS) / 1000} seconds`);
        pushNotice('Your microphone picked up talking or noise. Please keep the room quiet during the assessment.', 'LOW');
      }
    }, NOISE_SAMPLE_MS);
    return () => clearInterval(interval);
  }, [getLevel, micLost, pushNotice, report]);

  useEffect(() => () => Object.values(saveTimers.current).forEach(clearTimeout), []);

  const sections = useMemo(() => {
    const groups: { title: string; items: { index: number; questionId: string; type: string }[] }[] = [];
    questions.forEach((q, index) => {
      const last = groups[groups.length - 1];
      const entry = { index, questionId: q.question.questionId, type: q.question.type };
      if (last && last.title === q.sectionTitle) last.items.push(entry);
      else groups.push({ title: q.sectionTitle, items: [entry] });
    });
    return groups;
  }, [questions]);

  const answeredCount = questions.filter(q => isAnswered(q.question.type, answers[q.question.questionId])).length;
  const item = questions[current];
  const saveState = item ? saveStates[item.question.questionId] : undefined;
  const timerClass = remaining <= 60 ? 'critical' : remaining <= 300 ? 'warn' : '';

  const reenterFullscreen = () => document.documentElement.requestFullscreen?.().catch(() => undefined);

  return (
    <div className="px-exam">
      <header className="px-topbar">
        <ShieldCheck size={18} className="text-primary-600 shrink-0" />
        <div className="px-topbar-title">{workspace.templateTitle}</div>
        <span className="text-xs text-muted desktop-only tabular">{answeredCount}/{questions.length} answered</span>
        <div className={`px-timer ${timerClass}`} aria-live="polite"><Clock size={16} /> {formatClock(remaining)}</div>
        <button className="btn btn-primary btn-sm" onClick={() => setConfirmSubmit(true)} disabled={submitting}>
          <Send size={14} /> Submit
        </button>
      </header>

      <div className="px-body">
        <nav className="px-nav" aria-label="Questions">
          {sections.map(section => (
            <div key={section.title}>
              <div className="px-nav-section">{section.title}</div>
              <div className="px-nav-grid">
                {section.items.map(entry => (
                  <button
                    key={entry.questionId}
                    className={`px-nav-btn ${isAnswered(entry.type, answers[entry.questionId]) ? 'answered' : ''} ${entry.index === current ? 'current' : ''}`}
                    onClick={() => setCurrent(entry.index)}
                    aria-label={`Question ${entry.index + 1}`}
                  >
                    {entry.index + 1}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <main className="px-main">
          {item ? (
            <ExamQuestionView
              key={item.question.questionId}
              attemptId={attemptId}
              item={item}
              index={current}
              total={questions.length}
              answer={answers[item.question.questionId]}
              onChange={(patch, immediate) => updateAnswer(item.question.questionId, patch, immediate)}
              lastSubmission={codeSubmissions[item.question.questionId]}
              onCodeSubmitted={result => {
                const questionId = item.question.questionId;
                setCodeSubmissions(prev => ({ ...prev, [questionId]: result }));
                // Submitting saved this code server-side as the answer.
                setSaveStates(prev => ({ ...prev, [questionId]: 'saved' }));
              }}
              onAttemptEnded={checkEnded}
            />
          ) : (
            <div className="empty-state p-12"><div className="empty-state-title">This assessment has no questions.</div></div>
          )}
        </main>
      </div>

      <footer className="px-footer">
        <button className="btn btn-outline btn-sm" disabled={current === 0} onClick={() => setCurrent(c => c - 1)}>
          <ChevronLeft size={15} /> Previous
        </button>
        <span className="px-save-state" aria-live="polite">
          {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'All changes saved' : saveState === 'error' ? 'Not saved' : ''}
        </span>
        <button className="btn btn-outline btn-sm" disabled={current >= questions.length - 1} onClick={() => setCurrent(c => c + 1)}>
          Next <ChevronRight size={15} />
        </button>
      </footer>

      <div className={`px-cam-float ${cameraLost || micLost || !lastCheckOk ? 'alert' : ''}`}>
        <video ref={attachVideo} autoPlay muted playsInline />
        <div className="px-cam-float-bar">
          <span className={`live-dot ${cameraLost ? 'off' : lastCheckOk ? '' : 'stale'}`} />
          <span className="flex-1">{cameraLost ? 'Camera off' : 'AI proctoring on'}</span>
          <span className={`px-cam-float-mic ${micLost ? 'off' : ''}`} title={micLost ? 'Microphone off' : 'Microphone on'}>
            {micLost ? <MicOff size={12} aria-label="Microphone off" /> : <Mic size={12} aria-label="Microphone on" />}
            {!micLost && <MicLevelMeter getLevel={getLevel} active compact />}
          </span>
        </div>
      </div>

      <div className="px-alerts">
        {notices.map(n => (
          <div key={n.id} className={`px-alert ${n.severity === 'RECRUITER' ? 'recruiter' : n.severity}`} role="alert">
            {n.severity === 'RECRUITER' ? <MessageSquareWarning size={16} className="text-primary-600 shrink-0" /> : <AlertTriangle size={16} className="text-warning shrink-0" />}
            <div className="flex-1">
              {n.severity === 'RECRUITER' && <div className="text-xs font-bold text-primary-600">Message from the recruiter</div>}
              {n.message}
            </div>
            {n.sticky && (
              <button className="btn btn-ghost btn-xs btn-icon" aria-label="Dismiss" onClick={() => setNotices(prev => prev.filter(x => x.id !== n.id))}><X size={14} /></button>
            )}
          </div>
        ))}
      </div>

      {(cameraLost || micLost || fullscreenLost) && (
        <div className="px-blocker">
          <div className="card px-blocker-card">
            {cameraLost ? (
              <>
                <Camera size={36} className="text-danger mx-auto mb-3" />
                <h3 className="font-bold text-lg mb-2">Your camera is off</h3>
                <p className="text-sm text-muted mb-4">This assessment is proctored. The timer keeps running — turn your camera back on to continue.</p>
                <button className="btn btn-primary" onClick={() => startCamera()}>Turn camera on</button>
              </>
            ) : micLost ? (
              <>
                <MicOff size={36} className="text-danger mx-auto mb-3" />
                <h3 className="font-bold text-lg mb-2">Your microphone is off</h3>
                <p className="text-sm text-muted mb-4">This assessment is proctored. The timer keeps running — turn your microphone back on to continue.</p>
                <button className="btn btn-primary" onClick={() => startMic()}>Turn microphone on</button>
              </>
            ) : (
              <>
                <Maximize size={36} className="text-warning mx-auto mb-3" />
                <h3 className="font-bold text-lg mb-2">You left full-screen mode</h3>
                <p className="text-sm text-muted mb-4">This has been recorded. Return to full screen to continue your assessment.</p>
                <button className="btn btn-primary" onClick={reenterFullscreen}>Return to full screen</button>
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmSubmit}
        title="Submit your assessment?"
        message={answeredCount < questions.length
          ? `You have answered ${answeredCount} of ${questions.length} questions. You can't change your answers after submitting.`
          : "You've answered every question. You can't change your answers after submitting."}
        confirmLabel={submitting ? 'Submitting…' : 'Submit'}
        onCancel={() => setConfirmSubmit(false)}
        onConfirm={async () => {
          setSubmitting(true);
          setConfirmSubmit(false);
          await finish('submit');
          setSubmitting(false);
        }}
      />
    </div>
  );
};

export default ExamWorkspace;
