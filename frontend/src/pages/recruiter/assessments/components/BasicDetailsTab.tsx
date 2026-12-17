import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { assessmentService } from '../../../../api/assessmentService';
import type { AssessmentTemplate } from '../../../../api/assessmentService';
import { jobService } from '../../../../api/jobService';
import type { Job } from '../../../../api/jobService';
import { useToast } from '../../../../contexts/ToastContext';
import { getErrorMessage } from '../../../../api/client';

interface FormState {
  title: string;
  description: string;
  instructions: string;
  jobId: string;
  jobTitle: string;
  durationMinutes: string;
  defaultMaxAttempts: string;
}

const toFormState = (t: AssessmentTemplate | null): FormState => ({
  title: t?.title || '',
  description: t?.description || '',
  instructions: t?.instructions || '',
  jobId: t?.jobId || '',
  jobTitle: '',
  durationMinutes: t?.durationMinutes != null ? String(t.durationMinutes) : '60',
  defaultMaxAttempts: t ? String(t.defaultMaxAttempts) : '1',
});

interface Props {
  template: AssessmentTemplate | null;
  locked: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onCreated: (created: AssessmentTemplate) => void;
  onUpdated: (updated: AssessmentTemplate) => void;
}

/**
 * Note on fields this tab deliberately does NOT include: the original brief also asked for
 * "start/expiry defaults" and a "result-release setting" here. Neither has a corresponding field
 * on AssessmentTemplate — schedule (scheduledStart/expiryTime) is set per-assignment, not
 * defaulted on the template, and result-release is likewise a per-AssessmentAssignment flag
 * (see AssignAssessmentRequest / AssessmentAssignment.resultReleased) with no template-level
 * counterpart. Rather than add inputs that couldn't be wired to anything real, these are called
 * out as a backend contract gap in the Phase 4 report instead.
 */
const BasicDetailsTab: React.FC<Props> = ({ template, locked, onDirtyChange, onCreated, onUpdated }) => {
  const { error } = useToast();
  const [form, setForm] = useState<FormState>(toFormState(template));
  const [saving, setSaving] = useState(false);

  const [jobQuery, setJobQuery] = useState('');
  const [jobResults, setJobResults] = useState<Job[]>([]);
  const [allMyJobs, setAllMyJobs] = useState<Job[]>([]);
  const [showJobDropdown, setShowJobDropdown] = useState(false);

  useEffect(() => {
    const initial = toFormState(template);
    setForm(initial);
    onDirtyChange(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template?.templateId]);

  useEffect(() => {
    jobService.getMyJobs(0, 100).then(res => {
      setAllMyJobs(res.content || []);
      const linked = (res.content || []).find(j => j.id === template?.jobId);
      if (linked) setForm(f => ({ ...f, jobTitle: linked.title }));
    }).catch(() => { /* job picker just stays empty */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template?.templateId]);

  useEffect(() => {
    if (!jobQuery.trim()) { setJobResults([]); return; }
    const q = jobQuery.trim().toLowerCase();
    setJobResults(allMyJobs.filter(j => j.title.toLowerCase().includes(q)).slice(0, 8));
  }, [jobQuery, allMyJobs]);

  const update = (patch: Partial<FormState>) => {
    setForm(prev => {
      const next = { ...prev, ...patch };
      onDirtyChange(true);
      return next;
    });
  };

  const handleSave = async () => {
    if (!form.title.trim()) {
      error('Title is required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        instructions: form.instructions.trim() || undefined,
        jobId: form.jobId || undefined,
        durationMinutes: form.durationMinutes ? Number(form.durationMinutes) : undefined,
        defaultMaxAttempts: form.defaultMaxAttempts ? Number(form.defaultMaxAttempts) : 1,
      };
      if (template) {
        const updated = await assessmentService.update(template.templateId, payload);
        onUpdated(updated);
      } else {
        const created = await assessmentService.create(payload);
        onCreated(created);
      }
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5" style={{ maxWidth: '38rem' }}>
      <div className="form-group">
        <label className="form-label">Assessment Title *</label>
        <input className="form-input" value={form.title} disabled={locked}
               onChange={e => update({ title: e.target.value })} placeholder="e.g. Backend Engineer — Coding Round" />
      </div>

      <div className="form-group">
        <label className="form-label">Description</label>
        <textarea className="form-textarea" value={form.description} disabled={locked}
                  onChange={e => update({ description: e.target.value })}
                  placeholder="A short internal description of what this assessment covers." />
      </div>

      <div className="form-group">
        <label className="form-label">Instructions for Candidates</label>
        <textarea className="form-textarea" value={form.instructions} disabled={locked}
                  onChange={e => update({ instructions: e.target.value })}
                  placeholder="Shown to the candidate before they start — e.g. allowed languages, expected effort, what's evaluated." />
      </div>

      <div className="form-group relative">
        <label className="form-label">Associated Job (optional)</label>
        {form.jobId ? (
          <div className="flex items-center gap-2">
            <span className="badge badge-info">{form.jobTitle || 'Selected job'}</span>
            {!locked && (
              <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => update({ jobId: '', jobTitle: '' })}>
                <X size={14} />
              </button>
            )}
          </div>
        ) : (
          <div className="input-group">
            <span className="input-icon"><Search size={14} /></span>
            <input
              className="form-input" disabled={locked}
              placeholder="Search your job postings…"
              value={jobQuery}
              onChange={e => { setJobQuery(e.target.value); setShowJobDropdown(true); }}
              onFocus={() => setShowJobDropdown(true)}
            />
          </div>
        )}
        {showJobDropdown && jobResults.length > 0 && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setShowJobDropdown(false)}></div>
            <div className="absolute z-50 left-0 right-0 border border-light rounded-lg mt-1 bg-white shadow-lg" style={{ maxHeight: '13rem', overflowY: 'auto' }}>
              {jobResults.map(job => (
                <button key={job.id} type="button" className="w-full text-left px-3 py-2 text-sm hover:bg-muted border-b"
                        onClick={() => { update({ jobId: job.id, jobTitle: job.title }); setJobQuery(''); setShowJobDropdown(false); }}>
                  <div className="font-semibold text-primary">{job.title}</div>
                  <div className="text-xs text-muted">{job.status}</div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="form-group">
          <label className="form-label">Duration (minutes)</label>
          <input type="number" min={1} className="form-input" value={form.durationMinutes} disabled={locked}
                 onChange={e => update({ durationMinutes: e.target.value })} />
        </div>
        <div className="form-group">
          <label className="form-label">Allowed Attempts</label>
          <input type="number" min={1} className="form-input" value={form.defaultMaxAttempts} disabled={locked}
                 onChange={e => update({ defaultMaxAttempts: e.target.value })} />
          <p className="form-hint">Default attempts a new assignment gets; a recruiter can override this per-candidate when assigning.</p>
        </div>
      </div>

      {template && (
        <div className="form-hint">Total marks ({template.totalMarks}) and question count ({template.totalQuestionCount}) are computed automatically from the Sections & Questions tab.</div>
      )}

      {!locked && (
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : template ? 'Save Basic Details' : 'Create Assessment'}
        </button>
      )}
    </div>
  );
};

export default BasicDetailsTab;
