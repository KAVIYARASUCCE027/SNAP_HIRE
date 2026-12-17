import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Circle, Image as ImageIcon, Send, ShieldAlert, X, XOctagon,
} from 'lucide-react';
import { proctoringMonitorService, EVENT_LABELS } from '../../../../api/proctoringMonitorService';
import type { MonitorAttemptDetail, ProctoringEvent, QuestionReview } from '../../../../api/proctoringMonitorService';
import { getErrorMessage } from '../../../../api/client';
import CodeEditor from '../../../../components/code/CodeEditor';
import CodeRunResults from '../../../../components/code/CodeRunResults';
import { languageLabel } from '../../../../components/code/codeFormat';
import { useToast } from '../../../../contexts/ToastContext';
import { formatAgo, formatClock, formatDateTime, secondsAgo, severityChip } from '../../../../utils/proctoringFormat';

const POLL_MS = 5000;
/** Evidence thumbnails loaded automatically for the newest events; older ones load on click. */
const AUTO_THUMBNAILS = 12;

interface Props {
  attemptId: string;
  onClose: () => void;
  /** Called after a warning/termination so the monitor grid refreshes immediately. */
  onChanged: () => void;
}

const OUTCOME_CHIP: Record<QuestionReview['outcome'], { label: string; chip: string }> = {
  CORRECT: { label: 'Correct', chip: 'chip chip-success' },
  PARTIALLY_CORRECT: { label: 'Partially correct', chip: 'chip chip-warning' },
  INCORRECT: { label: 'Incorrect', chip: 'chip chip-danger' },
  UNANSWERED: { label: 'Unanswered', chip: 'chip' },
  PENDING_REVIEW: { label: 'Needs review', chip: 'chip chip-info' },
};

const isCodeReview = (review: QuestionReview) => review.type === 'CODING' || review.type === 'DEBUGGING';

const MonitorAttemptDrawer: React.FC<Props> = ({ attemptId, onClose, onChanged }) => {
  const { success, error } = useToast();
  const [detail, setDetail] = useState<MonitorAttemptDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [liveFrame, setLiveFrame] = useState<{ dataUrl: string; capturedAt: string } | null>(null);
  const [liveFrameFailed, setLiveFrameFailed] = useState(false);
  const [referenceFrame, setReferenceFrame] = useState<string | null>(null);
  const [referenceFailed, setReferenceFailed] = useState(false);
  const [evidence, setEvidence] = useState<Record<string, string>>({});
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [warning, setWarning] = useState('');
  const [sending, setSending] = useState(false);
  const [terminateOpen, setTerminateOpen] = useState(false);
  const [terminateReason, setTerminateReason] = useState('');
  const [terminating, setTerminating] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [fetchedAt, setFetchedAt] = useState(() => Date.now());
  const lastFrameRef = useRef<string | undefined>(undefined);
  const evidenceRef = useRef(evidence);
  useEffect(() => { evidenceRef.current = evidence; }, [evidence]);

  const loadEvidence = useCallback(async (evidenceId: string) => {
    if (evidenceRef.current[evidenceId]) return evidenceRef.current[evidenceId];
    const ev = await proctoringMonitorService.evidence(evidenceId);
    setEvidence(prev => ({ ...prev, [evidenceId]: ev.dataUrl }));
    return ev.dataUrl;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await proctoringMonitorService.attemptDetail(attemptId);
      setDetail(data);
      setFetchedAt(Date.now());
      setLoadError(null);

      const lastFrameAt = data.candidate.proctoring?.lastFrameAt;
      if (lastFrameAt && lastFrameAt !== lastFrameRef.current) {
        lastFrameRef.current = lastFrameAt;
        proctoringMonitorService.latestSnapshot(attemptId)
          .then(ev => { setLiveFrame({ dataUrl: ev.dataUrl, capturedAt: lastFrameAt }); setLiveFrameFailed(false); })
          .catch(() => {
            lastFrameRef.current = undefined; // try again on the next refresh
            setLiveFrameFailed(true);
          });
      }
      data.events.filter(e => e.evidenceId).slice(0, AUTO_THUMBNAILS)
        .forEach(e => loadEvidence(e.evidenceId!).catch(() => undefined));
      return data;
    } catch (err) {
      setLoadError(getErrorMessage(err));
      return null;
    }
  }, [attemptId, loadEvidence]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      const data = await refresh();
      const active = data?.candidate.attempt?.status === 'ACTIVE';
      if (!cancelled && (active || data === null)) timer = setTimeout(loop, POLL_MS);
    };
    loop();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [refresh]);

  useEffect(() => {
    if (!detail?.referenceEvidenceId) return;
    proctoringMonitorService.evidence(detail.referenceEvidenceId)
      .then(ev => { setReferenceFrame(ev.dataUrl); setReferenceFailed(false); })
      .catch(() => setReferenceFailed(true));
  }, [detail?.referenceEvidenceId]);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { clearInterval(tick); window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const candidate = detail?.candidate;
  const attempt = candidate?.attempt;
  const proctoring = candidate?.proctoring;
  const analysis = proctoring?.lastAnalysis;
  const active = attempt?.status === 'ACTIVE';
  // The coding test on its own: what the judged coding/debugging questions earned.
  const codeReviews = detail?.questionReviews.filter(isCodeReview) ?? [];
  const codingScore = codeReviews.length > 0 ? {
    awarded: Math.round(codeReviews.reduce((sum, r) => sum + (r.awardedMarks ?? 0), 0) * 100) / 100,
    marks: codeReviews.reduce((sum, r) => sum + r.marks, 0),
  } : null;
  const remaining = active && attempt?.remainingSeconds != null ? attempt.remainingSeconds - Math.floor((nowMs - fetchedAt) / 1000) : null;

  const sendWarning = async () => {
    if (!warning.trim()) return;
    setSending(true);
    try {
      await proctoringMonitorService.sendWarning(attemptId, warning.trim());
      success('The candidate will see your warning within a few seconds.', 'Warning sent');
      setWarning('');
      refresh();
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const terminate = async () => {
    if (!terminateReason.trim()) return;
    setTerminating(true);
    try {
      await proctoringMonitorService.terminate(attemptId, terminateReason.trim());
      success('The attempt was ended and the answers so far were kept for review.', 'Assessment terminated');
      setTerminateOpen(false);
      setTerminateReason('');
      await refresh();
      onChanged();
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setTerminating(false);
    }
  };

  const openEvidence = async (event: ProctoringEvent) => {
    if (!event.evidenceId) return;
    try {
      setLightbox(await loadEvidence(event.evidenceId));
    } catch (err) {
      error(getErrorMessage(err));
    }
  };

  const signal = (label: string, value: React.ReactNode, tone?: 'good' | 'bad') => (
    <div className="pm-signal">
      <div className="pm-signal-label">{label}</div>
      <div className={`pm-signal-value ${tone ?? ''}`}>{value}</div>
    </div>
  );

  return (
    <div className="pm-drawer-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="pm-drawer" role="dialog" aria-modal="true" aria-label="Candidate proctoring details">
        <div className="pm-drawer-head">
          <div className="min-w-0 flex-1">
            <div className="font-bold text-lg truncate">{candidate?.candidateName || candidate?.candidateEmail || 'Candidate'}</div>
            <div className="text-xs text-muted truncate">{[candidate?.candidateEmail, detail?.templateTitle].filter(Boolean).join(' · ')}</div>
          </div>
          {remaining !== null && <span className="px-timer" style={{ marginLeft: 0 }}>{formatClock(remaining)}</span>}
          <button className="btn btn-ghost btn-sm btn-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        {!detail ? (
          <div className="pm-drawer-body">
            {loadError ? <div className="alert alert-error">{loadError}</div> : <div className="skeleton rounded-xl" style={{ height: '20rem' }} />}
          </div>
        ) : (
          <div className="pm-drawer-body">
            {attempt?.status === 'TERMINATED' && (
              <div className="alert alert-error"><XOctagon size={16} className="shrink-0" /> {attempt.terminationReason || 'This attempt was terminated.'}</div>
            )}

            <div className="pm-feeds">
              <div className="pm-feed">
                {liveFrame
                  ? <img src={liveFrame.dataUrl} alt="Latest webcam frame" />
                  : !proctoring?.lastFrameAt ? 'No webcam frames yet'
                    : liveFrameFailed ? "Couldn't load the latest frame" : 'Loading the latest frame…'}
                {proctoring && (
                  <span className="pm-thumb-badge pm-feed-label" style={{ top: 'auto' }}>
                    <span className={`live-dot ${active ? (proctoring.feedStatus === 'LIVE' ? '' : 'stale') : 'off'}`} />
                    {active ? (proctoring.feedStatus === 'LIVE' ? 'LIVE' : 'NO SIGNAL') : 'Last frame'} · {formatAgo(secondsAgo(proctoring.lastFrameAt, nowMs))}
                  </span>
                )}
              </div>
              <div className="pm-feed">
                {referenceFrame
                  ? <img src={referenceFrame} alt="Identity verification photo" />
                  : !detail.referenceEvidenceId ? 'No verification photo'
                    : referenceFailed ? "Couldn't load the verification photo" : 'Loading the verification photo…'}
                <span className="pm-thumb-badge pm-feed-label" style={{ top: 'auto' }}>Verification photo</span>
              </div>
            </div>

            <div className="pm-signals">
              {signal('Time left', remaining !== null ? formatClock(remaining) : attempt?.submittedAt ? 'Finished' : '—')}
              {signal('Answered', attempt ? `${attempt.answeredCount}/${attempt.totalQuestions}` : '—')}
              {signal('Faces', analysis?.faceCount ?? '—', analysis?.faceCount === 1 ? 'good' : analysis?.faceCount != null ? 'bad' : undefined)}
              {signal('People', analysis?.personCount ?? '—', (analysis?.personCount ?? 0) > 1 ? 'bad' : undefined)}
              {signal('Phone', analysis?.phoneDetected == null ? '—' : analysis.phoneDetected ? 'Detected' : 'None', analysis?.phoneDetected ? 'bad' : analysis?.phoneDetected === false ? 'good' : undefined)}
              {signal('Gaze', analysis?.gaze ? analysis.gaze.toLowerCase() : '—', analysis?.gaze === 'LEFT' || analysis?.gaze === 'RIGHT' ? 'bad' : undefined)}
              {signal('Identity',
                !proctoring?.identityVerificationAvailable ? 'Not available'
                  : analysis?.identityMatched == null ? 'Not checked'
                  : analysis.identityMatched ? 'Match' : 'Mismatch',
                analysis?.identityMatched === false ? 'bad' : analysis?.identityMatched ? 'good' : undefined)}
              {signal('Risk', proctoring ? `${proctoring.riskScore} · ${proctoring.riskLevel.toLowerCase()}` : '—', proctoring?.riskLevel === 'HIGH' ? 'bad' : undefined)}
            </div>

            {attempt?.autoScore != null && (
              <div className="card p-4 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex gap-6 flex-wrap">
                  <div>
                    <div className="text-xs text-muted font-semibold">Auto-graded score</div>
                    <div className="text-xl font-bold tabular">{attempt.autoScore} / {attempt.autoGradableMarks}</div>
                  </div>
                  {codingScore && (
                    <div>
                      <div className="text-xs text-muted font-semibold">Coding</div>
                      <div className="text-xl font-bold tabular">{codingScore.awarded} / {codingScore.marks}</div>
                    </div>
                  )}
                </div>
                {!!attempt.pendingManualReviewCount && (
                  <span className="chip chip-info">{attempt.pendingManualReviewCount} answer{attempt.pendingManualReviewCount === 1 ? '' : 's'} to review manually</span>
                )}
              </div>
            )}

            {active && (
              <div className="card p-4 space-y-3">
                <div className="font-semibold text-sm flex items-center gap-2"><ShieldAlert size={15} /> Intervene</div>
                <div className="flex gap-2 flex-wrap">
                  <input className="form-input" style={{ flex: '1 1 12rem', minWidth: 0 }} placeholder="e.g. Please keep your face in view of the camera" maxLength={300}
                         value={warning} onChange={e => setWarning(e.target.value)}
                         onKeyDown={e => { if (e.key === 'Enter') sendWarning(); }} />
                  <button className="btn btn-primary btn-sm" onClick={sendWarning} disabled={sending || !warning.trim()}>
                    <Send size={14} /> {sending ? 'Sending…' : 'Warn'}
                  </button>
                </div>
                <button className="btn btn-danger btn-sm" onClick={() => setTerminateOpen(true)}>
                  <XOctagon size={14} /> Terminate assessment
                </button>
              </div>
            )}

            <div className="card p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="font-semibold text-sm">Proctoring timeline</div>
                <span className="text-xs text-muted">{detail.events.length} event{detail.events.length === 1 ? '' : 's'}</span>
              </div>
              {detail.events.length === 0 ? (
                <p className="text-sm text-muted">Nothing suspicious recorded.</p>
              ) : (
                <div className="pm-timeline">
                  {detail.events.map(event => (
                    <div key={event.eventId} className="pm-event">
                      <div className="pm-event-time">{new Date(event.occurredAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={severityChip(event.severity)}>{EVENT_LABELS[event.type] ?? event.type}</span>
                          <span className="text-xs text-muted">{event.source === 'AI' ? 'AI camera' : event.source === 'BROWSER' ? 'Browser' : event.source === 'RECRUITER' ? 'Recruiter' : 'System'}</span>
                        </div>
                        <div className="pm-event-msg">{event.message}</div>
                      </div>
                      {event.evidenceId ? (
                        <button className="pm-evidence-thumb" onClick={() => openEvidence(event)} aria-label="View evidence frame">
                          {evidence[event.evidenceId] ? <img src={evidence[event.evidenceId]} alt="" /> : <ImageIcon size={16} />}
                        </button>
                      ) : <span />}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card p-4">
              <button className="flex items-center gap-2 font-semibold text-sm w-full" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'inherit' }}
                      onClick={() => setShowReview(v => !v)}>
                {showReview ? <ChevronDown size={16} /> : <ChevronRight size={16} />} Answers ({detail.questionReviews.length} questions)
              </button>
              {showReview && (
                <div className="space-y-3 mt-3">
                  {detail.questionReviews.map((q, i) => <AnswerReview key={q.questionId} index={i} review={q} />)}
                </div>
              )}
            </div>

            <p className="text-xs text-muted">
              Started {formatDateTime(attempt?.startedAt)}{attempt?.submittedAt ? ` · ended ${formatDateTime(attempt.submittedAt)}` : ''} · attempt {attempt?.attemptNumber} of {candidate?.maxAttempts}
            </p>
          </div>
        )}
      </aside>

      {lightbox && (
        <div className="pm-lightbox" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="Evidence frame" />
        </div>
      )}

      {terminateOpen && (
        <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !terminating) setTerminateOpen(false); }}>
          <div className="modal-content modal-sm" role="alertdialog" aria-modal="true" aria-labelledby="terminate-title">
            <div className="modal-body">
              <div className="confirm-dialog-icon confirm-dialog-icon-danger"><AlertTriangle size={22} /></div>
              <h3 id="terminate-title" className="font-bold text-lg mb-2 text-center">Terminate this assessment?</h3>
              <p className="text-sm text-muted text-center mb-3">The candidate's exam ends immediately. Answers so far are kept, and the reason is recorded on the timeline.</p>
              <textarea className="form-textarea" rows={3} maxLength={500} placeholder="Reason (required)"
                        value={terminateReason} onChange={e => setTerminateReason(e.target.value)} autoFocus />
            </div>
            <div className="modal-footer" style={{ justifyContent: 'center' }}>
              <button className="btn btn-outline" onClick={() => setTerminateOpen(false)} disabled={terminating}>Cancel</button>
              <button className="btn btn-danger" onClick={terminate} disabled={terminating || !terminateReason.trim()}>
                {terminating ? 'Terminating…' : 'Terminate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const AnswerReview: React.FC<{ index: number; review: QuestionReview }> = ({ index, review }) => {
  const outcome = OUTCOME_CHIP[review.outcome];
  const picked = new Set(review.answer?.selectedOptionIds ?? []);
  const written = review.answer?.code ?? review.answer?.textAnswer;
  const evaluation = review.codeEvaluation;
  return (
    <div className="pm-review">
      <div className="flex items-start justify-between gap-2 mb-1">
        <div className="font-semibold text-sm">Q{index + 1}. {review.title}</div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={outcome.chip}>{outcome.label}</span>
          <span className="text-xs text-muted tabular">{review.awardedMarks ?? '–'} / {review.marks}</span>
        </div>
      </div>
      <div className="text-xs text-muted mb-2">
        {review.sectionTitle} · {review.type.replace('_', ' ').toLowerCase()}
        {isCodeReview(review) && review.answer?.language ? ` · ${languageLabel(review.answer.language)}` : ''}
      </div>
      {isCodeReview(review) && written ? (
        <div className="space-y-3">
          <div className="pm-review-code">
            <CodeEditor value={written} language={review.answer?.language ?? ''} readOnly ariaLabel="Submitted code" height="auto" />
          </div>
          {evaluation ? (
            <CodeRunResults
              mode="submit"
              verdict={evaluation.verdict}
              passedCount={evaluation.passedCount}
              totalCount={evaluation.totalCount}
              compileOutput={evaluation.compileOutput}
              results={evaluation.results ?? []}
              incomplete={!evaluation.complete}
            />
          ) : (
            <p className="text-xs text-muted">This code hasn't been judged.</p>
          )}
        </div>
      ) : review.options.length > 0 ? (
        review.options.map(o => (
          <div key={o.optionId} className={`pm-review-option ${o.correct ? 'correct' : picked.has(o.optionId) ? 'picked-wrong' : ''}`}>
            {picked.has(o.optionId) ? <CheckCircle2 size={14} /> : <Circle size={14} />}
            <span>{o.text}</span>
            {o.correct && <span className="text-xs">(correct)</span>}
          </div>
        ))
      ) : written ? (
        <pre className="px-pre">{review.answer?.language ? `// ${review.answer.language}\n` : ''}{written}</pre>
      ) : (
        <p className="text-sm text-muted italic">No answer.</p>
      )}
      {review.gradingGuidance && <p className="text-xs text-muted mt-2">Grading guidance: {review.gradingGuidance}</p>}
    </div>
  );
};

export default MonitorAttemptDrawer;
