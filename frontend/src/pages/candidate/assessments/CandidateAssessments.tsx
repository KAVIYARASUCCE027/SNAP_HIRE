import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, ClipboardList, Clock, FileQuestion, ShieldCheck } from 'lucide-react';
import { assessmentAttemptService } from '../../../api/assessmentAttemptService';
import type { AssignmentStatus, CandidateAssignment } from '../../../api/assessmentAttemptService';
import { getErrorMessage } from '../../../api/client';
import { formatDateTime } from '../../../utils/proctoringFormat';
import '../../../styles/proctoring.css';

const STATUS: Record<AssignmentStatus, { label: string; chip: string }> = {
  ASSIGNED: { label: 'Scheduled', chip: 'chip chip-info' },
  AVAILABLE: { label: 'Ready to start', chip: 'chip chip-success' },
  VERIFICATION_PENDING: { label: 'Started', chip: 'chip chip-warning' },
  IN_PROGRESS: { label: 'In progress', chip: 'chip chip-warning' },
  SUBMITTED: { label: 'Submitted', chip: 'chip' },
  AUTO_SUBMITTED: { label: 'Auto-submitted', chip: 'chip' },
  EXPIRED: { label: 'Missed', chip: 'chip chip-danger' },
  EVALUATED: { label: 'Evaluated', chip: 'chip chip-success' },
  CANCELLED: { label: 'Cancelled', chip: 'chip' },
  TERMINATED: { label: 'Terminated', chip: 'chip chip-danger' },
};

type Action = { label: string; enabled: boolean; hint?: string };

/** Mirrors the backend's start rules for display only — the server re-checks all of them. */
const actionFor = (a: CandidateAssignment, now: number): Action | null => {
  if (a.status === 'IN_PROGRESS') return { label: 'Resume assessment', enabled: true };
  if (a.status === 'VERIFICATION_PENDING') return { label: 'Continue', enabled: true };
  if (['EXPIRED', 'CANCELLED', 'EVALUATED', 'TERMINATED'].includes(a.status)) return null;

  const opensAt = new Date(a.scheduledStart).getTime();
  const closesAt = new Date(a.expiryTime).getTime();
  if (a.attemptsUsed >= a.maxAttempts) return null;
  if (now < opensAt) return { label: 'Not open yet', enabled: false, hint: `Opens ${formatDateTime(a.scheduledStart)}` };
  if (now >= closesAt) return null;
  return { label: a.attemptsUsed > 0 ? 'Retake assessment' : 'Start assessment', enabled: true };
};

const CandidateAssessments: React.FC = () => {
  const navigate = useNavigate();
  const [assignments, setAssignments] = useState<CandidateAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const load = () => {
    setLoading(true);
    setLoadError(null);
    assessmentAttemptService.myAssignments()
      .then(page => setAssignments(page.content ?? []))
      .catch(err => setLoadError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Assessments</h1>
        <p className="text-muted">Tests recruiters have assigned to you. Every assessment is AI-proctored — you'll need a working webcam.</p>
      </div>

      {loading ? (
        <div className="ca-grid">{[1, 2].map(i => <div key={i} className="skeleton rounded-xl" style={{ height: '12rem' }} />)}</div>
      ) : loadError ? (
        <div className="card empty-state p-12">
          <ClipboardList className="empty-state-icon" />
          <div className="empty-state-title">Couldn't load your assessments</div>
          <div className="empty-state-text">{loadError}</div>
          <button className="btn btn-outline mt-2" onClick={load}>Try again</button>
        </div>
      ) : assignments.length === 0 ? (
        <div className="card empty-state p-12">
          <ClipboardList className="empty-state-icon" />
          <div className="empty-state-title">No assessments yet</div>
          <div className="empty-state-text">When a recruiter shortlists you and assigns a test, it will show up here.</div>
        </div>
      ) : (
        <div className="ca-grid">
          {assignments.map(a => {
            const status = STATUS[a.status] ?? { label: a.status, chip: 'chip' };
            const action = actionFor(a, now);
            return (
              <div key={a.assignmentId} className="card ca-card">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-bold text-lg leading-snug">{a.templateTitle || 'Assessment'}</h3>
                    {a.jobTitle && <div className="text-sm text-muted truncate">{a.jobTitle}</div>}
                  </div>
                  <span className={status.chip}>{status.label}</span>
                </div>
                <div className="ca-meta">
                  {a.durationMinutes && <span><Clock size={14} /> {a.durationMinutes} min</span>}
                  {a.questionCount != null && <span><FileQuestion size={14} /> {a.questionCount} questions</span>}
                  <span><ShieldCheck size={14} /> Proctored</span>
                  <span>Attempts {a.attemptsUsed}/{a.maxAttempts}</span>
                </div>
                <div className="ca-window flex items-center gap-2">
                  <CalendarClock size={13} /> {formatDateTime(a.scheduledStart)} – {formatDateTime(a.expiryTime)}
                </div>
                {action && (
                  <div>
                    <button className="btn btn-primary w-full" disabled={!action.enabled}
                            onClick={() => navigate(`/candidate/assessments/${a.assignmentId}/exam`)}>
                      {action.label}
                    </button>
                    {action.hint && <p className="form-hint text-center">{action.hint}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CandidateAssessments;
