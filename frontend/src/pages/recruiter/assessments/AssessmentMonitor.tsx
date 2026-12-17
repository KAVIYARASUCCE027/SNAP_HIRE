import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, CameraOff, CheckCircle2, Clock, Pause, Play, ShieldAlert,
  ShieldCheck, UserPlus, Users, Video, XOctagon, Hourglass, ScanFace,
} from 'lucide-react';
import { proctoringMonitorService, EVENT_LABELS } from '../../../api/proctoringMonitorService';
import type { MonitorCandidate, MonitorOverview } from '../../../api/proctoringMonitorService';
import type { ProctoringEventType } from '../../../api/assessmentAttemptService';
import { getErrorMessage } from '../../../api/client';
import AssignAssessmentModal from '../../../components/assessments/AssignAssessmentModal';
import MonitorAttemptDrawer from './components/MonitorAttemptDrawer';
import { EVENT_SEVERITY, formatAgo, formatClock, secondsAgo, severityChip } from '../../../utils/proctoringFormat';
import '../../../styles/proctoring.css';

const POLL_MS = 5000;

type Filter = 'ALL' | 'LIVE' | 'FLAGGED' | 'DONE' | 'WAITING';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'LIVE', label: 'Live now' },
  { value: 'FLAGGED', label: 'Flagged' },
  { value: 'DONE', label: 'Finished' },
  { value: 'WAITING', label: 'Not started' },
];

interface Snapshot { dataUrl: string; capturedAt: string }

const isLive = (c: MonitorCandidate) => c.attempt?.status === 'ACTIVE' || c.attempt?.status === 'SUBMITTING';
const isDone = (c: MonitorCandidate) => c.attempt?.status === 'SUBMITTED' || c.attempt?.status === 'TERMINATED' || c.attempt?.status === 'EVALUATED';

const statusLabel = (c: MonitorCandidate): { text: string; chip: string } => {
  const attempt = c.attempt;
  if (!attempt) {
    if (c.assignmentStatus === 'EXPIRED') return { text: 'Expired', chip: 'chip' };
    if (c.assignmentStatus === 'ASSIGNED') return { text: 'Scheduled', chip: 'chip chip-info' };
    return { text: 'Not started', chip: 'chip' };
  }
  switch (attempt.status) {
    case 'NOT_STARTED': return { text: 'Verifying identity', chip: 'chip chip-info' };
    case 'ACTIVE':
    case 'SUBMITTING': return { text: 'In progress', chip: 'chip chip-success' };
    case 'TERMINATED': return { text: 'Terminated', chip: 'chip chip-danger' };
    default: return { text: attempt.submissionType === 'TIME_EXPIRED' ? 'Auto-submitted' : 'Submitted', chip: 'chip' };
  }
};

/**
 * Live proctoring wall for one assessment: every assigned candidate as a card with their latest
 * webcam frame, time left, progress, and AI risk. Polls every few seconds (pausable); frames are
 * re-downloaded only when a newer one exists. Clicking a card opens the full timeline with evidence,
 * warning / terminate actions and the answer review.
 */
const AssessmentMonitor: React.FC = () => {
  const { templateId = '' } = useParams<{ templateId: string }>();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<MonitorOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot>>({});
  const [openAttemptId, setOpenAttemptId] = useState<string | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [fetchedAt, setFetchedAt] = useState(() => Date.now());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const snapshotsRef = useRef(snapshots);
  useEffect(() => { snapshotsRef.current = snapshots; }, [snapshots]);

  const refresh = useCallback(async () => {
    try {
      const data = await proctoringMonitorService.overview(templateId);
      setOverview(data);
      setFetchedAt(Date.now());
      setLoadError(null);

      // Download a frame only when the server has a newer one than we already show.
      const stale = data.candidates.filter(c => {
        const attemptId = c.attempt?.attemptId;
        const lastFrameAt = c.proctoring?.lastFrameAt;
        return attemptId && lastFrameAt && snapshotsRef.current[attemptId]?.capturedAt !== lastFrameAt;
      });
      const frames = await Promise.all(stale.map(c =>
        proctoringMonitorService.latestSnapshot(c.attempt!.attemptId)
          .then(ev => [c.attempt!.attemptId, { dataUrl: ev.dataUrl, capturedAt: c.proctoring!.lastFrameAt! }] as const)
          .catch(() => null)));
      const fresh = frames.filter((f): f is NonNullable<typeof f> => f !== null);
      if (fresh.length) setSnapshots(prev => ({ ...prev, ...Object.fromEntries(fresh) }));
    } catch (err) {
      setLoadError(getErrorMessage(err));
    }
  }, [templateId]);

  useEffect(() => {
    if (paused) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      await refresh();
      if (!cancelled) timer = setTimeout(loop, POLL_MS);
    };
    loop();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [refresh, paused]);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const visible = useMemo(() => {
    const list = overview?.candidates ?? [];
    const filtered = list.filter(c => {
      switch (filter) {
        case 'LIVE': return isLive(c);
        case 'FLAGGED': return c.proctoring?.riskLevel === 'HIGH';
        case 'DONE': return isDone(c);
        case 'WAITING': return !c.attempt || c.attempt.status === 'NOT_STARTED';
        default: return true;
      }
    });
    // Live candidates first, riskiest on top — the ones a proctor needs to look at.
    return [...filtered].sort((a, b) =>
      Number(isLive(b)) - Number(isLive(a))
      || (b.proctoring?.riskScore ?? 0) - (a.proctoring?.riskScore ?? 0)
      || (a.candidateName || '').localeCompare(b.candidateName || ''));
  }, [overview, filter]);

  const closeDrawer = useCallback(() => setOpenAttemptId(null), []);
  const elapsedSinceFetch = Math.floor((nowMs - fetchedAt) / 1000);

  if (!overview && loadError) {
    return (
      <div className="max-w-3xl mx-auto card empty-state p-12">
        <ShieldAlert className="empty-state-icon" />
        <div className="empty-state-title">Couldn't open the monitor</div>
        <div className="empty-state-text">{loadError}</div>
        <button className="btn btn-outline mt-2" onClick={() => navigate('/recruiter/assessments')}>Back to assessments</button>
      </div>
    );
  }

  const summary = overview?.summary;
  const kpis = [
    { label: 'Assigned', value: summary?.assigned, icon: Users },
    { label: 'Live now', value: summary?.live, icon: Video },
    { label: 'Verifying', value: summary?.verifying, icon: ScanFace },
    { label: 'Finished', value: summary?.completed, icon: CheckCircle2 },
    { label: 'Terminated', value: summary?.terminated, icon: XOctagon },
    { label: 'Flagged', value: summary?.flagged, icon: AlertTriangle },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="pm-toolbar">
        <div className="flex items-center gap-3 min-w-0">
          <button className="btn btn-ghost btn-sm btn-icon" onClick={() => navigate('/recruiter/assessments')} aria-label="Back"><ArrowLeft size={18} /></button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`live-dot ${paused ? 'off' : ''}`} />
              <span className="text-xs font-semibold text-muted uppercase tracking-wide">{paused ? 'Paused' : 'Live proctoring'}</span>
            </div>
            <h1 className="text-2xl font-bold truncate">{overview?.title ?? 'Loading…'}</h1>
            {overview && (
              <p className="text-sm text-muted">
                {overview.totalQuestions} questions · {overview.totalMarks} marks{overview.durationMinutes ? ` · ${overview.durationMinutes} min` : ''} · webcam checked every {overview.frameIntervalSeconds}s
              </p>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-outline btn-sm" onClick={() => setPaused(p => !p)}>
            {paused ? <><Play size={14} /> Resume</> : <><Pause size={14} /> Pause</>}
          </button>
          {overview?.templateStatus === 'PUBLISHED' && (
            <button className="btn btn-primary btn-sm" onClick={() => setAssignOpen(true)}>
              <UserPlus size={14} /> Assign candidates
            </button>
          )}
        </div>
      </div>

      {loadError && overview && <div className="alert alert-warning">Connection problem, retrying: {loadError}</div>}

      <div className="pm-kpis">
        {kpis.map(k => (
          <div key={k.label} className="pm-kpi">
            <div className="pm-kpi-label"><k.icon size={13} /> {k.label}</div>
            <div className="pm-kpi-value">{k.value ?? '–'}</div>
          </div>
        ))}
      </div>

      <div className="tabs">
        {FILTERS.map(f => (
          <button key={f.value} className={`tab ${filter === f.value ? 'active' : ''}`} onClick={() => setFilter(f.value)}>{f.label}</button>
        ))}
      </div>

      {!overview ? (
        <div className="pm-grid">{[1, 2, 3].map(i => <div key={i} className="skeleton rounded-xl" style={{ height: '18rem' }} />)}</div>
      ) : overview.candidates.length === 0 ? (
        <div className="card empty-state p-12">
          <Users className="empty-state-icon" />
          <div className="empty-state-title">No candidates assigned yet</div>
          <div className="empty-state-text">Assign this assessment to shortlisted candidates — they'll appear here and you can watch their proctored attempts live.</div>
          {overview.templateStatus === 'PUBLISHED' && (
            <button className="btn btn-primary mt-2" onClick={() => setAssignOpen(true)}><UserPlus size={15} /> Assign candidates</button>
          )}
        </div>
      ) : visible.length === 0 ? (
        <div className="card empty-state p-10">
          <div className="empty-state-title">Nobody matches this filter right now</div>
        </div>
      ) : (
        <div className="pm-grid">
          {visible.map(c => (
            <CandidateCard
              key={c.assignmentId}
              candidate={c}
              snapshot={c.attempt ? snapshots[c.attempt.attemptId] : undefined}
              elapsedSinceFetch={elapsedSinceFetch}
              nowMs={nowMs}
              onOpen={() => c.attempt && setOpenAttemptId(c.attempt.attemptId)}
            />
          ))}
        </div>
      )}

      {openAttemptId && (
        <MonitorAttemptDrawer
          attemptId={openAttemptId}
          onClose={closeDrawer}
          onChanged={refresh}
        />
      )}

      {overview && (
        <AssignAssessmentModal
          open={assignOpen}
          templateId={overview.templateId}
          templateTitle={overview.title}
          onClose={() => setAssignOpen(false)}
          onAssigned={() => refresh()}
        />
      )}
    </div>
  );
};

interface CardProps {
  candidate: MonitorCandidate;
  snapshot?: Snapshot;
  elapsedSinceFetch: number;
  nowMs: number;
  onOpen: () => void;
}

const CandidateCard: React.FC<CardProps> = ({ candidate: c, snapshot, elapsedSinceFetch, nowMs, onOpen }) => {
  const live = isLive(c);
  const status = statusLabel(c);
  const proctoring = c.proctoring;
  const attempt = c.attempt;
  const remaining = live && attempt?.remainingSeconds != null ? attempt.remainingSeconds - elapsedSinceFetch : null;
  const flagged = proctoring?.riskLevel === 'HIGH';
  const topViolations = Object.entries(proctoring?.violationCounts ?? {})
    .sort(([, a], [, b]) => (b ?? 0) - (a ?? 0))
    .slice(0, 4) as [ProctoringEventType, number][];
  const frameAge = secondsAgo(proctoring?.lastFrameAt, nowMs);
  const name = c.candidateName?.trim() || c.candidateEmail || 'Candidate';

  return (
    <button type="button" className={`pm-card ${flagged ? 'flagged' : ''}`} onClick={onOpen} disabled={!attempt}
            title={attempt ? 'Open proctoring details' : 'This candidate has not opened the assessment yet'}>
      <div className="pm-thumb">
        {snapshot && <img src={snapshot.dataUrl} alt={`Latest webcam frame of ${name}`} />}
        {!snapshot && (
          attempt?.status === 'NOT_STARTED' ? <><ScanFace size={26} /> Verifying identity</>
            : live ? <><CameraOff size={26} /> Waiting for camera</>
            : attempt ? <><Video size={26} /> No frames captured</>
            : <><Hourglass size={26} /> Not started</>
        )}
        {live && proctoring && (
          <span className="pm-thumb-badge">
            <span className={`live-dot ${proctoring.feedStatus === 'LIVE' ? '' : 'stale'}`} />
            {proctoring.feedStatus === 'LIVE' ? 'LIVE' : `NO SIGNAL · ${formatAgo(frameAge)}`}
          </span>
        )}
        {remaining !== null && <span className="pm-thumb-timer"><Clock size={10} style={{ display: 'inline', marginRight: 3 }} />{formatClock(remaining)}</span>}
      </div>

      <div className="pm-card-body">
        <div className="min-w-0">
          <div className="pm-card-name">{name}</div>
          <div className="pm-card-sub">{c.candidateEmail || `Attempts ${c.attemptsUsed}/${c.maxAttempts}`}</div>
        </div>

        <div className="pm-row">
          <span className={status.chip}>{status.text}</span>
          {attempt && <span className="tabular">{attempt.answeredCount}/{attempt.totalQuestions} answered</span>}
        </div>

        {attempt && (
          <div className="progress-bar" style={{ height: '0.375rem' }}>
            <div className="progress-bar-fill" style={{ width: `${attempt.totalQuestions ? (attempt.answeredCount / attempt.totalQuestions) * 100 : 0}%` }} />
          </div>
        )}

        {proctoring && (
          <>
            <div className="pm-row">
              <span className="flex items-center gap-1">
                {proctoring.riskLevel === 'LOW' ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                Risk {proctoring.riskScore} · {proctoring.violationCount} flag{proctoring.violationCount === 1 ? '' : 's'}
              </span>
              {attempt?.autoScore != null && (
                <span className="tabular font-semibold">{attempt.autoScore}/{attempt.autoGradableMarks} auto</span>
              )}
            </div>
            <div className={`risk-meter risk-${proctoring.riskLevel}`}><span style={{ width: `${proctoring.riskScore}%` }} /></div>
            <div className="pm-chips">
              {topViolations.map(([type, count]) => (
                <span key={type} className={severityChip(EVENT_SEVERITY[type])}>{EVENT_LABELS[type]} ×{count}</span>
              ))}
              {topViolations.length === 0 && <span className="chip chip-success">No flags</span>}
            </div>
          </>
        )}
      </div>
    </button>
  );
};

export default AssessmentMonitor;
