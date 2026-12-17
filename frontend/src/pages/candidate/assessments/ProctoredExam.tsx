import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Ban, Camera, CheckCircle2, Clock, Eye, FileQuestion, Maximize, Mic, MonitorSmartphone, RefreshCw,
  ScanFace, ShieldCheck, Smartphone, UserX, XOctagon, Hourglass,
} from 'lucide-react';
import { assessmentAttemptService } from '../../../api/assessmentAttemptService';
import type { AttemptStatus, AttemptSubmission, AttemptWorkspace, CandidateAssignment } from '../../../api/assessmentAttemptService';
import { getErrorMessage } from '../../../api/client';
import { useWebcam } from '../../../hooks/useWebcam';
import { useMicrophone } from '../../../hooks/useMicrophone';
import DeviceCheck from './components/DeviceCheck';
import ExamWorkspace from './components/ExamWorkspace';
import '../../../styles/proctoring.css';

type Phase = 'loading' | 'setup' | 'exam' | 'finished' | 'unavailable';

interface FinishedState { status: AttemptStatus; submission?: AttemptSubmission; terminationReason?: string }

const RULES = [
  { icon: Camera, text: 'Your webcam stays on for the whole assessment. An AI proctor checks a still image every few seconds.' },
  { icon: Mic, text: 'Your microphone stays on too. Sustained talking or noise is flagged — sound is only measured on your device, never recorded or uploaded.' },
  { icon: ScanFace, text: 'We take a verification photo before you start and compare it with the person taking the test.' },
  { icon: UserX, text: 'Only you may be in view — another person in the frame is flagged.' },
  { icon: Smartphone, text: 'Keep phones and other devices out of sight. A visible phone is flagged with a photo as evidence.' },
  { icon: Eye, text: 'Keep looking at the screen. Repeatedly looking away is flagged.' },
  { icon: Maximize, text: 'The assessment runs in full screen. Leaving full screen, switching tabs, or copy/paste is recorded.' },
  { icon: MonitorSmartphone, text: 'The recruiter can watch your attempt live, send you warnings, and end the assessment for misconduct.' },
];

/**
 * Candidate's proctored assessment flow: rules & consent -> camera & microphone check -> identity
 * photo -> begin (timer starts, full screen) -> exam -> result. A refresh mid-exam lands back here:
 * the open attempt is resumed after the camera and microphone are back on, with the server-side
 * timer still running.
 */
const ProctoredExam: React.FC = () => {
  const { assignmentId = '' } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();
  const camera = useWebcam();
  const { status: cameraStatus, start: startCamera, stop: stopCamera, capture, attachVideo } = camera;
  const microphone = useMicrophone();
  const { status: micStatus, start: startMic, stop: stopMic } = microphone;

  const [phase, setPhase] = useState<Phase>('loading');
  const [assignment, setAssignment] = useState<CandidateAssignment | null>(null);
  const [workspace, setWorkspace] = useState<AttemptWorkspace | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState<FinishedState | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const a = await assessmentAttemptService.getAssignment(assignmentId);
        if (cancelled) return;
        setAssignment(a);
        if (a.status === 'IN_PROGRESS' || a.status === 'VERIFICATION_PENDING') {
          // Resume the open attempt (consent was already given when it was created).
          try {
            const ws = await assessmentAttemptService.startOrResume(assignmentId, false);
            if (!cancelled) setWorkspace(ws);
          } catch {
            /* the open attempt ended in the meantime — fall through to a fresh start */
          }
        }
        if (!cancelled) setPhase('setup');
      } catch (err) {
        if (!cancelled) { setMessage(getErrorMessage(err)); setPhase('unavailable'); }
      }
    })();
    return () => { cancelled = true; };
  }, [assignmentId]);

  const leaveFullscreen = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined); };

  const handleFinished = useCallback((result: FinishedState) => {
    setFinished(result);
    setPhase('finished');
    stopCamera();
    stopMic();
    leaveFullscreen();
  }, [stopCamera, stopMic]);

  useEffect(() => () => leaveFullscreen(), []);

  const resuming = workspace?.status === 'ACTIVE';
  const verified = !!workspace?.verificationCompleted;
  const cameraReady = cameraStatus === 'ready';
  const micReady = micStatus === 'ready';
  const devicesReady = cameraReady && micReady;
  const consented = consent || !!workspace;

  /** One click for both; one after the other, so the browser asks one permission at a time. */
  const turnOnDevices = async () => {
    if (!cameraReady) await startCamera(camera.deviceId);
    if (!micReady) await startMic(microphone.deviceId);
  };

  const takePhoto = () => {
    setVerifyError(null);
    const image = capture(960, 0.85);
    if (!image) setVerifyError('The camera is still starting — try again in a second.');
    setPhoto(image);
  };

  const verify = async () => {
    if (!photo) return;
    setBusy(true);
    setVerifyError(null);
    try {
      const ws = workspace ?? await assessmentAttemptService.startOrResume(assignmentId, true);
      setWorkspace(ws);
      if (ws.status === 'ACTIVE') return; // resumed an attempt that was already running
      const result = await assessmentAttemptService.verifyIdentity(ws.attemptId, photo);
      if (!result.accepted) {
        setVerifyError(result.reason || 'We could not verify your photo. Please retake it.');
        setPhoto(null);
        return;
      }
      setWorkspace({ ...ws, verificationCompleted: true, proctoring: { ...ws.proctoring, identityVerificationAvailable: result.identityVerificationAvailable } });
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setVerifyError(status === 503
        ? "Photo verification is temporarily unavailable. Your timer hasn't started — please try again in a few minutes."
        : getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const begin = async () => {
    if (!workspace) return;
    setBusy(true);
    setVerifyError(null);
    // Must be requested inside the click handler — browsers only allow full screen on a user gesture.
    // Deliberately not awaited: some embedded browsers never settle this promise (neither entering
    // full screen nor rejecting), which would leave the candidate stuck on "Starting…".
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    try {
      const ws = resuming ? await assessmentAttemptService.getWorkspace(workspace.attemptId) : await assessmentAttemptService.begin(workspace.attemptId);
      if (ws.status !== 'ACTIVE') {
        handleFinished({ status: ws.status, terminationReason: ws.terminationReason });
        return;
      }
      setWorkspace(ws);
      setPhase('exam');
    } catch (err) {
      leaveFullscreen();
      setVerifyError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (phase === 'loading') {
    return <div className="px-page flex items-center justify-center"><span className="spinner spinner-lg" /></div>;
  }

  if (phase === 'unavailable') {
    return (
      <div className="px-page">
        <div className="px-result card text-center">
          <Ban size={40} className="text-danger mx-auto mb-3" />
          <h1 className="text-xl font-bold mb-2">This assessment isn't available</h1>
          <p className="text-muted mb-5">{message}</p>
          <Link to="/candidate/assessments" className="btn btn-outline">Back to my assessments</Link>
        </div>
      </div>
    );
  }

  if (phase === 'exam' && workspace) {
    return <div className="px-page"><ExamWorkspace workspace={workspace} camera={camera} microphone={microphone} onFinished={handleFinished} /></div>;
  }

  if (phase === 'finished' && finished) {
    const terminated = finished.status === 'TERMINATED';
    const timedOut = finished.submission?.submissionType === 'TIME_EXPIRED';
    return (
      <div className="px-page">
        <div className="px-result card text-center">
          {terminated ? <XOctagon size={44} className="text-danger mx-auto mb-3" />
            : timedOut ? <Hourglass size={44} className="text-warning mx-auto mb-3" />
            : <CheckCircle2 size={44} className="text-success mx-auto mb-3" />}
          <h1 className="text-2xl font-bold mb-2">
            {terminated ? 'Assessment terminated' : timedOut ? "Time's up — answers submitted" : 'Assessment submitted'}
          </h1>
          <p className="text-muted mb-2">
            {terminated
              ? finished.terminationReason || 'Your assessment was ended by the proctor.'
              : 'Thank you. Your answers have been recorded and the recruiter will review your results.'}
          </p>
          {finished.submission && (
            <p className="text-sm text-muted mb-5">You answered {finished.submission.answeredCount} of {finished.submission.totalQuestions} questions.</p>
          )}
          <button className="btn btn-primary" onClick={() => navigate('/candidate/assessments')}>Back to my assessments</button>
        </div>
      </div>
    );
  }

  // ---------------- setup ----------------
  const steps = [
    { label: 'Rules & consent', done: consented },
    { label: 'Camera & mic', done: devicesReady },
    { label: 'Identity', done: verified || resuming },
    { label: resuming ? 'Resume' : 'Begin', done: false },
  ];
  const currentStep = steps.findIndex(s => !s.done);

  return (
    <div className="px-page">
      <div className="px-precheck">
        <button className="btn btn-ghost btn-sm mb-3" onClick={() => { stopCamera(); stopMic(); navigate('/candidate/assessments'); }}>
          <ArrowLeft size={15} /> My assessments
        </button>

        <div className="mb-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary-600 uppercase tracking-wide mb-1"><ShieldCheck size={14} /> AI-proctored assessment</div>
          <h1 className="text-2xl font-bold">{assignment?.templateTitle || workspace?.templateTitle || 'Assessment'}</h1>
          <div className="ca-meta mt-2">
            {assignment?.jobTitle && <span>{assignment.jobTitle}</span>}
            {assignment?.durationMinutes && <span><Clock size={14} /> {assignment.durationMinutes} minutes</span>}
            {assignment?.questionCount != null && <span><FileQuestion size={14} /> {assignment.questionCount} questions</span>}
            {assignment && <span>Attempt {Math.min(assignment.attemptsUsed + 1, assignment.maxAttempts)} of {assignment.maxAttempts}</span>}
          </div>
        </div>

        <div className="px-steps">
          {steps.map((s, i) => (
            <span key={s.label} className={`px-step ${s.done ? 'done' : i === currentStep ? 'current' : ''}`}>
              {s.done ? <CheckCircle2 size={13} /> : <span className="tabular">{i + 1}</span>} {s.label}
            </span>
          ))}
        </div>

        {resuming && (
          <div className="alert alert-warning mb-4">
            <Clock size={16} className="shrink-0" /> Your assessment is already in progress and the timer is still running. Turn your camera and microphone on and resume.
          </div>
        )}

        <div className="px-precheck-grid">
          <div className="card space-y-4">
            <h2 className="font-bold text-lg">Before you start</h2>
            {assignment?.instructions && <div className="alert alert-info whitespace-pre-line">{assignment.instructions}</div>}
            <ul className="px-rules">
              {RULES.map(rule => <li key={rule.text}><rule.icon size={16} /> <span>{rule.text}</span></li>)}
            </ul>
            <label className="flex items-start gap-3 text-sm cursor-pointer" style={{ lineHeight: 1.5 }}>
              <input type="checkbox" className="mt-1" checked={consented} disabled={!!workspace}
                     onChange={e => setConsent(e.target.checked)} />
              <span>I agree to be proctored by webcam and microphone for this assessment, and I understand my images and the events above are recorded and shared with the recruiter.</span>
            </label>
            <p className="text-xs text-muted">The timer starts only when you press Begin — verifying your identity does not use any of your time.</p>
          </div>

          <div className="card space-y-4">
            <h2 className="font-bold text-lg">{resuming ? 'Camera & microphone check' : 'Camera, microphone & identity'}</h2>
            <div className="px-camera">
              {photo ? (
                <img src={photo} alt="Your verification photo" />
              ) : cameraReady ? (
                <>
                  <video ref={attachVideo} autoPlay muted playsInline />
                  {!verified && !resuming && <div className="px-camera-guide" />}
                </>
              ) : (
                <div className="text-center p-4 text-sm">
                  <Camera size={32} className="mx-auto mb-2" />
                  {cameraStatus === 'denied' ? 'Camera access was blocked. Allow it in your browser’s site settings, then try again.'
                    : cameraStatus === 'unavailable' ? 'No usable camera was found on this device.'
                    : cameraStatus === 'ended' ? 'Your camera was disconnected.'
                    : cameraStatus === 'requesting' ? 'Waiting for camera permission…'
                    : 'Your camera is off.'}
                </div>
              )}
            </div>

            <DeviceCheck camera={camera} microphone={microphone} locked={!consented} />

            {verifyError && <div className="alert alert-error">{verifyError}</div>}

            {!devicesReady ? (
              <>
                <p className="text-sm text-muted">
                  {consented ? 'Turn on your camera and microphone to continue.' : 'Agree to be proctored first, then turn on your camera and microphone.'}
                </p>
                <button
                  className="btn btn-primary w-full"
                  disabled={!consented || cameraStatus === 'requesting' || micStatus === 'requesting'}
                  onClick={() => void turnOnDevices()}
                >
                  <Camera size={16} /> <Mic size={16} /> Turn on camera &amp; microphone
                </button>
              </>
            ) : resuming ? (
              <button className="btn btn-success w-full" disabled={busy} onClick={begin}>
                {busy ? 'Resuming…' : 'Resume assessment'}
              </button>
            ) : !verified ? (
              photo ? (
                <div className="flex gap-2">
                  <button className="btn btn-outline flex-1" disabled={busy} onClick={() => setPhoto(null)}><RefreshCw size={15} /> Retake</button>
                  <button className="btn btn-primary flex-1" disabled={busy} onClick={verify}>{busy ? 'Verifying…' : 'Use this photo'}</button>
                </div>
              ) : (
                <>
                  <p className="text-sm text-muted">Center your face inside the guide, in good light, with nobody else in view.</p>
                  <button className="btn btn-primary w-full" onClick={takePhoto}><ScanFace size={16} /> Take verification photo</button>
                </>
              )
            ) : (
              <>
                <div className="alert alert-success"><CheckCircle2 size={16} className="shrink-0" /> Identity verified. You're ready.</div>
                {!workspace?.proctoring.identityVerificationAvailable && (
                  <p className="text-xs text-muted">Face matching is unavailable right now; the other proctoring checks stay active.</p>
                )}
                <button className="btn btn-success w-full" disabled={busy} onClick={begin}>
                  {busy ? 'Starting…' : `Begin assessment${workspace?.durationMinutes ? ` · ${workspace.durationMinutes} min` : ''}`}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProctoredExam;
