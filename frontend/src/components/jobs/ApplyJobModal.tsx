import React, { useEffect, useState } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import { resumeService } from '../../api/resumeService';
import type { Resume } from '../../api/resumeService';
import { applicationService } from '../../api/applicationService';
import type { Application } from '../../api/applicationService';
import { getErrorMessage } from '../../api/client';
import axios from 'axios';

interface Props {
  open: boolean;
  jobId: string;
  jobTitle?: string;
  onClose: () => void;
  onApplied: (application: Application) => void;
  /** The backend rejects a duplicate application with 409 — the candidate already applied
   * (possibly in another tab), so this is a success-shaped outcome, not a form error. */
  onAlreadyApplied?: () => void;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;

/**
 * Applying always needs a resume attached — this replaces the old silent
 * "pick whichever resume happens to be active" behavior with an explicit choice, and lets a
 * candidate with no resume on file upload one inline instead of being bounced to another page.
 */
const ApplyJobModal: React.FC<Props> = ({ open, jobId, jobTitle, onClose, onApplied, onAlreadyApplied }) => {
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [newFile, setNewFile] = useState<File | null>(null);
  const [coverLetter, setCoverLetter] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNewFile(null);
    setCoverLetter('');
    setFormError(null);
    setLoading(true);
    setLoadError(null);
    let cancelled = false;
    resumeService.getMyResumes()
      .then(list => {
        if (cancelled) return;
        setResumes(list);
        const active = list.find(r => r.active) || list[0];
        setSelectedResumeId(active ? active.id : '__upload');
        if (!active) setNewFile(null);
      })
      .catch(err => !cancelled && setLoadError(getErrorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [open]);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFormError(null);
    if (file && file.size > MAX_FILE_BYTES) {
      setFormError('That file is larger than 10 MB. Choose a smaller PDF or Word document.');
      e.target.value = '';
      return;
    }
    setNewFile(file);
  };

  const handleSubmit = async () => {
    setFormError(null);
    if (selectedResumeId === '__upload' && !newFile) {
      setFormError('Choose a resume file to upload.');
      return;
    }
    if (!selectedResumeId) {
      setFormError('Select a resume to apply with.');
      return;
    }

    setSubmitting(true);
    try {
      let resumeId = selectedResumeId;
      if (selectedResumeId === '__upload' && newFile) {
        const uploaded = await resumeService.upload(newFile);
        resumeId = uploaded.id;
      }
      const application = await applicationService.apply({
        jobId,
        resumeId,
        coverLetter: coverLetter.trim() || undefined,
      });
      onApplied(application);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        onAlreadyApplied?.();
        return;
      }
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !submitting) onClose(); }}>
      <div className="modal-content" role="dialog" aria-modal="true" aria-labelledby="apply-dialog-title">
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <FileText size={18} className="text-primary-600" />
            <h3 id="apply-dialog-title" className="font-bold text-lg">Apply{jobTitle ? ` for ${jobTitle}` : ''}</h3>
          </div>
          <button className="btn btn-ghost btn-sm btn-icon" onClick={onClose} aria-label="Close" disabled={submitting}><X size={18} /></button>
        </div>

        <div className="modal-body space-y-4">
          {loadError && <div className="alert alert-error">{loadError}</div>}

          <div className="form-group mb-0">
            <div className="form-label">Resume</div>
            {loading ? (
              <p className="text-sm text-muted">Loading your resumes…</p>
            ) : (
              <div className="space-y-2">
                {resumes.map(r => (
                  <label key={r.id} className="aa-candidate" style={{ cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="apply-resume"
                      checked={selectedResumeId === r.id}
                      onChange={() => setSelectedResumeId(r.id)}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">
                        {r.title || r.originalFileName} {r.active && <span className="text-xs text-primary-600">(active)</span>}
                      </div>
                      <div className="text-xs text-muted truncate">{r.originalFileName}</div>
                    </div>
                  </label>
                ))}

                <label className="aa-candidate" style={{ cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="apply-resume"
                    checked={selectedResumeId === '__upload'}
                    onChange={() => setSelectedResumeId('__upload')}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm">Upload a new resume</div>
                    {selectedResumeId === '__upload' && (
                      <div className="mt-2">
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx"
                          className="form-input"
                          onChange={handleFileChange}
                        />
                        <p className="form-hint">PDF or Word document, up to 10 MB.</p>
                        {newFile && (
                          <p className="text-xs text-muted flex items-center gap-1 mt-1">
                            <Upload size={12} /> {newFile.name} ({(newFile.size / 1024).toFixed(0)} KB)
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </label>
              </div>
            )}
          </div>

          <div className="form-group mb-0">
            <label className="form-label" htmlFor="apply-cover-letter">Cover letter (optional)</label>
            <textarea
              id="apply-cover-letter"
              className="form-input"
              rows={4}
              placeholder="Tell the recruiter why you're a great fit for this role…"
              value={coverLetter}
              onChange={e => setCoverLetter(e.target.value)}
            />
          </div>

          {formError && <div className="alert alert-error">{formError}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn btn-outline" onClick={onClose} disabled={submitting}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting || loading}>
            {submitting ? 'Submitting…' : 'Submit application'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ApplyJobModal;
