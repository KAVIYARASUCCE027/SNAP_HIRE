import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  UploadCloud, FileText, CheckCircle2, Eye,
  Download, BookOpen, Calendar, Star, Trash2, Loader2, AlertCircle, FileSearch,
} from 'lucide-react';
import { resumeService } from '../../../api/resumeService';
import type { Resume } from '../../../api/resumeService';
import { getErrorMessage } from '../../../api/client';
import { useToast } from '../../../contexts/ToastContext';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';

const RESUME_TIPS = [
  'Use a clean and professional format',
  'Highlight your skills and achievements',
  'Keep it concise and easy to read',
  'Tailor your resume for each job',
];

const MAX_FILE_BYTES = 10 * 1024 * 1024;

const formatDate = (value?: string) => {
  if (!value) return 'Unknown date';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Unknown date'
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) +
      ', ' + date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
};

const formatSize = (bytes: number) => {
  if (!bytes) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const fileTypeTag = (fileType: string) => {
  if (fileType.includes('pdf')) return 'PDF';
  if (fileType.includes('wordprocessingml')) return 'DOCX';
  if (fileType.includes('msword')) return 'DOC';
  return 'FILE';
};

const ResumeManagement: React.FC = () => {
  const { success, error: toastError, warning } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [resumes, setResumes] = useState<Resume[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Resume | null>(null);

  const fetchResumes = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await resumeService.getMyResumes();
      setResumes(list);
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchResumes(); }, [fetchResumes]);

  const uploadFile = async (file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      warning('That file is larger than 10 MB. Choose a smaller PDF or Word document.');
      return;
    }
    const supported = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (!supported.includes(file.type)) {
      warning('Only PDF, DOC, or DOCX files are supported.');
      return;
    }
    setUploading(true);
    try {
      await resumeService.upload(file);
      success('Resume uploaded successfully.');
      await fetchResumes();
    } catch (err) {
      toastError(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) uploadFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadFile(file);
  };

  const handleView = async (resume: Resume) => {
    try {
      await resumeService.openResume(resume.id);
    } catch (err) {
      toastError(getErrorMessage(err));
    }
  };

  const handleDownload = async (resume: Resume) => {
    try {
      const blob = await resumeService.download(resume.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = resume.originalFileName || resume.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      toastError(getErrorMessage(err));
    }
  };

  const handleActivate = async (resume: Resume) => {
    setActioningId(resume.id);
    try {
      await resumeService.activate(resume.id);
      success(`"${resume.title}" is now your active resume.`);
      await fetchResumes();
    } catch (err) {
      toastError(getErrorMessage(err));
    } finally {
      setActioningId(null);
    }
  };

  const handleDelete = (resume: Resume) => setDeleteTarget(resume);

  const confirmDelete = async () => {
    const resume = deleteTarget;
    if (!resume) return;
    setDeleteTarget(null);
    setActioningId(resume.id);
    try {
      await resumeService.delete(resume.id);
      success('Resume deleted.');
      await fetchResumes();
    } catch (err) {
      toastError(getErrorMessage(err));
    } finally {
      setActioningId(null);
    }
  };

  const activeResume = resumes.find(r => r.active);
  const parsedCount = resumes.filter(r => r.parsingStatus === 'COMPLETED').length;
  const lastUpdated = resumes.reduce<string | undefined>((latest, r) => {
    if (!latest) return r.updatedAt;
    return new Date(r.updatedAt) > new Date(latest) ? r.updatedAt : latest;
  }, undefined);

  const detectedSkills = Array.from(new Set([
    ...(activeResume?.parsedData?.skills || []),
    ...(activeResume?.parsedData?.programmingLanguages || []),
    ...(activeResume?.parsedData?.frameworks || []),
  ]));

  return (
    <div className="resume-page">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.doc,.docx"
        style={{ display: 'none' }}
        onChange={handleFileInputChange}
      />

      {/* Main column */}
      <div className="resume-main-col">

        <div>
          <h1 className="text-2xl font-extrabold">My Resume</h1>
          <p className="text-muted text-sm">Manage your resumes and improve your chances</p>
        </div>

        {/* Upload & Tips */}
        <div className="resume-upload-grid">
          <div
            className="resume-upload-box"
            onDragOver={e => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            style={dragOver ? { borderColor: 'var(--primary-500)', background: 'var(--bg-accent)' } : undefined}
          >
            <div className="resume-upload-icon">{uploading ? <Loader2 size={24} className="animate-spin" /> : <UploadCloud size={24} />}</div>
            <h3 className="font-bold mb-2">Upload New Resume</h3>
            <p className="text-xs text-muted mb-6">
              Drag and drop your resume here, or{' '}
              <span className="text-primary-600 font-semibold" style={{ cursor: 'pointer' }} onClick={() => fileInputRef.current?.click()}>browse</span><br />
              PDF, DOC, DOCX (Max 10MB)
            </p>
            <button className="btn btn-outline btn-sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
              {uploading ? 'Uploading…' : 'Choose File'}
            </button>
          </div>

          <div className="card flex flex-col justify-center">
            <h3 className="font-bold mb-6">Resume Tips</h3>
            <div className="space-y-4">
              {RESUME_TIPS.map((tip) => (
                <div key={tip} className="resume-tip-row">
                  <span className="resume-tip-check"><CheckCircle2 size={10} strokeWidth={3} /></span>
                  <span className="text-sm font-medium text-secondary">{tip}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Resumes list */}
        <div>
          <h3 className="font-bold mb-4">My Resumes ({resumes.length})</h3>

          {loading ? (
            <div className="space-y-4">
              {[1, 2].map(i => <div key={i} className="skeleton h-24 rounded-xl" />)}
            </div>
          ) : loadError ? (
            <div className="alert alert-error">{loadError}</div>
          ) : resumes.length === 0 ? (
            <div className="empty-state card p-10">
              <FileText className="empty-state-icon" />
              <div className="empty-state-title">No resumes yet</div>
              <div className="empty-state-text">Upload your first resume to start applying to jobs.</div>
            </div>
          ) : (
            <div className="space-y-4">
              {resumes.map(r => (
                <div key={r.id} className="resume-card">
                  <div className="flex gap-6 items-center">
                    <div className="resume-card-icon" style={{ background: fileTypeTag(r.fileType) === 'PDF' ? 'var(--danger-50)' : 'var(--info-50)', color: fileTypeTag(r.fileType) === 'PDF' ? 'var(--danger-500)' : 'var(--info-500)' }}>
                      <FileText size={24} />
                      <span className="resume-card-type-tag" style={{ background: fileTypeTag(r.fileType) === 'PDF' ? 'var(--danger-500)' : 'var(--info-500)' }}>{fileTypeTag(r.fileType)}</span>
                    </div>
                    <div>
                      <div className="flex items-center gap-3 mb-1">
                        <h4 className="resume-card-name">{r.title || r.originalFileName}</h4>
                        {r.active && <span className="resume-active-badge">Active</span>}
                      </div>
                      <div className="resume-card-role">{r.originalFileName}</div>
                      <div className="resume-card-meta-row">
                        <span className="flex items-center gap-1"><Calendar size={12} /> Uploaded on {formatDate(r.createdAt)}</span>
                        <span>{formatSize(r.fileSize)}</span>
                        <span className="flex items-center gap-2">
                          <span className="resume-tag">Version {r.version}</span>
                          {r.parsingStatus === 'COMPLETED' && <span className="resume-parsed-tag"><CheckCircle2 size={12} /> Parsed Successfully</span>}
                          {r.parsingStatus === 'PROCESSING' && <span className="resume-tag flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Parsing…</span>}
                          {r.parsingStatus === 'FAILED' && <span className="resume-tag flex items-center gap-1" style={{ color: 'var(--danger-500)' }}><AlertCircle size={12} /> Parsing failed</span>}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="resume-card-actions">
                      <div className="resume-card-actions-stack">
                        <button className="btn btn-primary btn-sm" onClick={() => handleView(r)}><Eye size={14} /> View</button>
                        <button className="btn btn-outline btn-sm" onClick={() => handleDownload(r)}><Download size={14} /> Download</button>
                        {!r.active && (
                          <button className="btn btn-outline btn-sm" onClick={() => handleActivate(r)} disabled={actioningId === r.id}>
                            <Star size={14} /> {actioningId === r.id ? 'Setting…' : 'Set Active'}
                          </button>
                        )}
                      </div>
                      <button
                        className="btn btn-outline btn-icon"
                        style={{ height: '4.375rem', color: 'var(--danger-500)' }}
                        onClick={() => handleDelete(r)}
                        disabled={actioningId === r.id}
                        title="Delete resume"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sidebar */}
      <div className="resume-side-col">

        <div className="card">
          <h3 className="font-bold mb-6">Resume Summary</h3>
          <div className="space-y-5">
            <div className="icon-row">
              <span className="icon-row-box" style={{ background: 'var(--bg-accent)', color: 'var(--primary-600)' }}><FileText size={20} /></span>
              <div><div className="icon-row-label">Total Resumes</div><div className="icon-row-value">{resumes.length}</div></div>
            </div>
            <div className="icon-row">
              <span className="icon-row-box" style={{ background: 'var(--bg-accent)', color: 'var(--primary-600)' }}><FileSearch size={20} /></span>
              <div><div className="icon-row-label">Active Resume</div><div className="icon-row-value">{activeResume ? (activeResume.title || activeResume.originalFileName) : 'None set'}</div></div>
            </div>
            <div className="icon-row">
              <span className="icon-row-box" style={{ background: 'var(--bg-accent)', color: 'var(--primary-600)' }}><Calendar size={20} /></span>
              <div><div className="icon-row-label">Last Updated</div><div className="icon-row-value">{lastUpdated ? formatDate(lastUpdated) : '—'}</div></div>
            </div>
            <div className="icon-row">
              <span className="icon-row-box" style={{ background: 'var(--bg-accent)', color: 'var(--primary-600)' }}><CheckCircle2 size={20} /></span>
              <div><div className="icon-row-label">Parsed</div><div className="icon-row-value">{parsedCount} of {resumes.length}</div></div>
            </div>
          </div>
        </div>

        <div className="card">
          <h3 className="font-bold mb-6">Skills Detected</h3>
          {detectedSkills.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {detectedSkills.slice(0, 14).map((s) => <span key={s} className="resume-skill-tag">{s}</span>)}
              {detectedSkills.length > 14 && (
                <span className="resume-skill-tag" style={{ background: 'var(--bg-accent)', color: 'var(--primary-600)', fontWeight: 600 }}>
                  +{detectedSkills.length - 14} more
                </span>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted">
              {activeResume ? 'No skills detected yet — parsing may still be in progress.' : 'Set an active resume to see its detected skills here.'}
            </p>
          )}
        </div>

        <div className="card">
          <h3 className="font-bold mb-2">How scoring works</h3>
          <p className="text-xs text-muted mb-4">
            Your resume is matched separately against every job you apply to, so there's no single
            score per resume. To see how well it fits a specific role, run an{' '}
            <Link to="/candidate/ai" className="text-link font-semibold">ATS self-check</Link> in the AI Career Assistant.
          </p>
          <Link to="/candidate/jobs" className="flex items-center gap-2 text-primary-600 text-sm font-semibold">
            <BookOpen size={16} /> Find Relevant Jobs →
          </Link>
        </div>

      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete this resume?"
        message={deleteTarget ? `"${deleteTarget.title}" will be permanently deleted. This can't be undone.` : ''}
        confirmLabel="Delete resume"
        tone="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default ResumeManagement;
