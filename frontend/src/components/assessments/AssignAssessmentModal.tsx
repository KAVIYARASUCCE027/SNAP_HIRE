import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ClipboardList, MonitorPlay, Users, X, XCircle } from 'lucide-react';
import { assessmentService } from '../../api/assessmentService';
import type { AssessmentTemplateSummary } from '../../api/assessmentService';
import { applicationService } from '../../api/applicationService';
import type { Application } from '../../api/applicationService';
import { proctoringMonitorService } from '../../api/proctoringMonitorService';
import type { BulkAssignOutcome } from '../../api/proctoringMonitorService';
import { getErrorMessage } from '../../api/client';
import '../../styles/proctoring.css';

export type AssignableApplication = Pick<Application, 'id' | 'candidateName' | 'candidateEmail' | 'jobTitle' | 'status'>;

interface Props {
  open: boolean;
  onClose: () => void;
  /** Candidates already picked (Applications page). When omitted, the dialog lists the recruiter's
   * shortlisted applicants to choose from (monitor page). */
  applications?: AssignableApplication[];
  /** Fixes the assessment (monitor page) — the template picker is hidden. */
  templateId?: string;
  templateTitle?: string;
  onAssigned?: (outcomes: BulkAssignOutcome[]) => void;
}

const toLocalInput = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/**
 * Assigns one published assessment to the selected candidates via the bulk endpoint. The backend
 * re-checks every candidate independently (shortlisted, ATS scan finished, no active duplicate), so
 * the per-candidate result list shown afterwards is the source of truth, not the selection itself.
 */
const AssignAssessmentModal: React.FC<Props> = ({ open, onClose, applications, templateId, templateTitle, onAssigned }) => {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState<AssessmentTemplateSummary[]>([]);
  const [pool, setPool] = useState<AssignableApplication[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedTemplateId, setSelectedTemplateId] = useState(templateId || '');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [maxAttempts, setMaxAttempts] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<BulkAssignOutcome[] | null>(null);

  const pickingCandidates = !applications;

  useEffect(() => {
    if (!open) return;
    const now = new Date();
    setStartsAt(toLocalInput(now));
    setExpiresAt(toLocalInput(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)));
    setMaxAttempts('');
    setOutcomes(null);
    setFormError(null);
    setSelectedTemplateId(templateId || '');
    setSelectedIds(new Set(applications?.map(a => a.id) ?? []));

    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    Promise.all([
      templateId ? Promise.resolve(null) : assessmentService.listMine({ status: 'PUBLISHED', size: 100, sort: 'title', direction: 'asc' }),
      pickingCandidates ? applicationService.getMyApplicants(0, 100, 'SHORTLISTED') : Promise.resolve(null),
    ])
      .then(([templatePage, applicantPage]) => {
        if (cancelled) return;
        if (templatePage) {
          setTemplates(templatePage.content);
          if (templatePage.content.length === 1) setSelectedTemplateId(templatePage.content[0].templateId);
        }
        if (applicantPage) setPool(applicantPage.content);
      })
      .catch(err => !cancelled && setLoadError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, templateId]);

  const candidates = applications ?? pool;
  const names = useMemo(() => new Map(candidates.map(c => [c.id, c.candidateName?.trim() || c.candidateEmail || 'Candidate'])), [candidates]);

  if (!open) return null;

  const toggle = (id: string) => setSelectedIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const allSelected = candidates.length > 0 && candidates.every(c => selectedIds.has(c.id));
  const toggleAll = () => setSelectedIds(allSelected ? new Set() : new Set(candidates.map(c => c.id)));

  const handleSubmit = async () => {
    setFormError(null);
    const start = new Date(startsAt);
    const expiry = new Date(expiresAt);
    if (!selectedTemplateId) return setFormError('Choose an assessment to assign.');
    if (selectedIds.size === 0) return setFormError('Select at least one candidate.');
    if (Number.isNaN(start.getTime()) || Number.isNaN(expiry.getTime())) return setFormError('Set both the start and end of the test window.');
    if (expiry <= start) return setFormError('The test window must end after it starts.');

    setSubmitting(true);
    try {
      const result = await proctoringMonitorService.bulkAssign({
        templateId: selectedTemplateId,
        applicationIds: [...selectedIds],
        scheduledStart: start.toISOString(),
        expiryTime: expiry.toISOString(),
        maxAttempts: maxAttempts ? Number(maxAttempts) : undefined,
      });
      setOutcomes(result);
      onAssigned?.(result);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const succeeded = outcomes?.filter(o => o.success).length ?? 0;

  return (
    <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !submitting) onClose(); }}>
      <div className="modal-content modal-lg" role="dialog" aria-modal="true" aria-labelledby="assign-dialog-title">
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <ClipboardList size={18} className="text-primary-600" />
            <h3 id="assign-dialog-title" className="font-bold text-lg">Assign proctored assessment</h3>
          </div>
          <button className="btn btn-ghost btn-sm btn-icon" onClick={onClose} aria-label="Close" disabled={submitting}><X size={18} /></button>
        </div>

        {outcomes ? (
          <>
            <div className="modal-body space-y-4">
              <div className={`alert ${succeeded === outcomes.length ? 'alert-success' : succeeded === 0 ? 'alert-error' : 'alert-warning'}`}>
                {succeeded} of {outcomes.length} candidate{outcomes.length === 1 ? '' : 's'} assigned. They'll find the test under Assessments once the window opens.
              </div>
              <div>
                {outcomes.map(o => (
                  <div key={o.applicationId} className="aa-outcome">
                    {o.success ? <CheckCircle2 size={16} className="text-success shrink-0" /> : <XCircle size={16} className="text-danger shrink-0" />}
                    <div>
                      <div className="font-semibold">{names.get(o.applicationId) || 'Candidate'}</div>
                      {!o.success && <div className="text-xs text-muted">{o.errorMessage || o.errorCode}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={onClose}>Done</button>
              {succeeded > 0 && !templateId && (
                <button className="btn btn-primary" onClick={() => navigate(`/recruiter/assessments/${selectedTemplateId}/monitor`)}>
                  <MonitorPlay size={15} /> Open live monitor
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="modal-body space-y-4">
              {loadError && <div className="alert alert-error">{loadError}</div>}

              {templateId ? (
                <div className="form-group mb-0">
                  <div className="form-label">Assessment</div>
                  <div className="font-semibold">{templateTitle || 'Selected assessment'}</div>
                </div>
              ) : (
                <div className="form-group mb-0">
                  <label className="form-label" htmlFor="assign-template">Assessment</label>
                  <select id="assign-template" className="form-select" value={selectedTemplateId}
                          onChange={e => setSelectedTemplateId(e.target.value)} disabled={loading}>
                    <option value="">{loading ? 'Loading…' : templates.length ? 'Choose a published assessment' : 'No published assessments yet'}</option>
                    {templates.map(t => (
                      <option key={t.templateId} value={t.templateId}>
                        {t.title} · {t.totalQuestionCount} questions{t.durationMinutes ? ` · ${t.durationMinutes} min` : ''}
                      </option>
                    ))}
                  </select>
                  <p className="form-hint">Only published assessments can be assigned. Every attempt is AI-proctored through the candidate's webcam.</p>
                </div>
              )}

              <div className="form-group mb-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="form-label mb-0 flex items-center gap-2"><Users size={14} /> Candidates ({selectedIds.size} of {candidates.length} selected)</div>
                  {candidates.length > 1 && (
                    <button type="button" className="text-xs font-semibold text-primary-600 hover:text-primary-700"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                            onClick={toggleAll}>
                      {allSelected ? 'Clear all' : `Select all ${candidates.length}`}
                    </button>
                  )}
                </div>
                {pickingCandidates && !loading && pool.length === 0 ? (
                  <p className="text-sm text-muted">No shortlisted applicants yet. Shortlist candidates on the Applications page first.</p>
                ) : (
                  <div className="aa-candidates">
                    {candidates.map(c => (
                      <label key={c.id} className="aa-candidate">
                        <input type="checkbox" checked={selectedIds.has(c.id)} onChange={() => toggle(c.id)} />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{c.candidateName?.trim() || 'Candidate'}</div>
                          <div className="text-xs text-muted truncate">{[c.candidateEmail, c.jobTitle].filter(Boolean).join(' · ')}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="aa-grid-2">
                <div className="form-group mb-0">
                  <label className="form-label" htmlFor="assign-start">Opens</label>
                  <input id="assign-start" type="datetime-local" className="form-input" value={startsAt} onChange={e => setStartsAt(e.target.value)} />
                </div>
                <div className="form-group mb-0">
                  <label className="form-label" htmlFor="assign-end">Closes</label>
                  <input id="assign-end" type="datetime-local" className="form-input" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} />
                </div>
              </div>
              <div className="form-group mb-0" style={{ maxWidth: '14rem' }}>
                <label className="form-label" htmlFor="assign-attempts">Attempts allowed</label>
                <input id="assign-attempts" type="number" min={1} max={10} className="form-input" placeholder="Template default"
                       value={maxAttempts} onChange={e => setMaxAttempts(e.target.value)} />
              </div>

              {formError && <div className="alert alert-error">{formError}</div>}
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={onClose} disabled={submitting}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting || loading}>
                {submitting ? 'Assigning…' : `Assign to ${selectedIds.size || ''} candidate${selectedIds.size === 1 ? '' : 's'}`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default AssignAssessmentModal;
