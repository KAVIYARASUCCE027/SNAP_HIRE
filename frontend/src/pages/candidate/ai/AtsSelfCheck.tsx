import React, { useEffect, useState } from 'react';
import {
  Target, Upload, Search, Loader2, Sparkles, TrendingUp, Award, Zap, Code2,
  GraduationCap, Briefcase, Check, X, Plus, ChevronRight, ShieldCheck, BarChart3,
} from 'lucide-react';
import { resumeService } from '../../../api/resumeService';
import type { Resume } from '../../../api/resumeService';
import { jobService } from '../../../api/jobService';
import type { Job } from '../../../api/jobService';
import { atsService } from '../../../api/atsService';
import type { AtsResult, CategoryScore } from '../../../api/atsService';
import { getErrorMessage } from '../../../api/client';
import { useToast } from '../../../contexts/ToastContext';

type KeywordTabKey = 'matched' | 'missing' | 'suggested';

/**
 * Presentation-only metadata keyed by the real `AtsResult.category` the backend computes
 * (EXCELLENT/STRONG/POTENTIAL/LOW — see ats-service's `_categorize`). Nothing below is a
 * separate judgment of its own; it just picks a heading/color/icon for a category the
 * deterministic scoring engine already decided.
 */
const CATEGORY_META: Record<string, {
  heading: string; badgeLabel: string; badgeClass: string; colorName: string; icon: React.ElementType;
}> = {
  EXCELLENT: { heading: 'Excellent Fit!', badgeLabel: 'Excellent Match', badgeClass: 'badge-success', colorName: 'success', icon: Award },
  STRONG: { heading: 'Strong Match!', badgeLabel: 'Strong Match', badgeClass: 'badge-info', colorName: 'info', icon: TrendingUp },
  POTENTIAL: { heading: 'Great Potential!', badgeLabel: 'Potential Match', badgeClass: 'badge-warning', colorName: 'warning', icon: Target },
  LOW: { heading: 'Room to Grow', badgeLabel: 'Low Match', badgeClass: 'badge-danger', colorName: 'danger', icon: Sparkles },
};
const RING_COLOR: Record<string, string> = {
  EXCELLENT: 'var(--success-500)', STRONG: 'var(--info-500)', POTENTIAL: 'var(--warning-500)', LOW: 'var(--danger-500)',
};

/** Picks an illustrative icon from a suggestion's own wording — cosmetic only, every word of the
 * suggestion text itself still comes straight from ats_engine's real category breakdown. */
const suggestionIcon = (text: string): React.ElementType => {
  const t = text.toLowerCase();
  if (t.includes('project')) return Code2;
  if (t.includes('experience') || t.includes('years')) return Briefcase;
  if (t.includes('education') || t.includes('degree')) return GraduationCap;
  if (t.includes('certif')) return Award;
  if (t.includes('wording') || t.includes('language')) return Sparkles;
  return Zap;
};

const ScoreRing: React.FC<{ score: number; color: string }> = ({ score, color }) => {
  const pct = Math.max(0, Math.min(100, score));
  return (
    <div className="ats-score-ring-wrap">
      <svg viewBox="0 0 36 36" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
        <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
          fill="none" stroke="var(--secondary-100)" strokeWidth="2.5" />
        <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
          fill="none" stroke={color} strokeWidth="2.5" strokeDasharray={`${pct}, 100`} strokeLinecap="round" />
      </svg>
      <div className="ats-score-ring-value">
        <span className="ats-score-ring-pct">{Math.round(pct)}%</span>
      </div>
    </div>
  );
};

/**
 * Candidate self-service: "how well does my resume match this job?" — before ever applying.
 * Reuses the exact same resume-upload flow and ATS scoring engine as the recruiter-facing
 * pipeline (see resumeService.upload and ats-service's /self-check, which shares its scoring
 * logic with the automatic recruiter pipeline in events/consumer.py) — nothing here is a
 * separate, parallel implementation. Every number and skill shown below is read straight off
 * the real AtsResult the backend returns — nothing on this page is invented or hardcoded.
 */
const AtsSelfCheck: React.FC = () => {
  const { error, success } = useToast();

  const [resumes, setResumes] = useState<Resume[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [jobQuery, setJobQuery] = useState('');
  const [jobResults, setJobResults] = useState<Job[]>([]);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [searchingJobs, setSearchingJobs] = useState(false);

  const [checking, setChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [result, setResult] = useState<AtsResult | null>(null);
  const [keywordTab, setKeywordTab] = useState<KeywordTabKey>('matched');

  useEffect(() => {
    resumeService.getMyResumes()
      .then(list => {
        setResumes(list);
        const active = list.find(r => r.active);
        if (active) setSelectedResumeId(active.id);
      })
      .catch(() => { /* candidate may not have any resumes yet — picker just stays empty */ });
  }, []);

  // Debounced job search-as-you-type, restricted to published (appliable) jobs.
  useEffect(() => {
    if (!jobQuery.trim() || selectedJob) { setJobResults([]); return; }
    const handle = setTimeout(async () => {
      setSearchingJobs(true);
      try {
        const res = await jobService.search({ keyword: jobQuery, status: 'PUBLISHED', page: 0, size: 8 });
        setJobResults(res.content || []);
      } catch {
        setJobResults([]);
      } finally {
        setSearchingJobs(false);
      }
    }, 350);
    return () => clearTimeout(handle);
  }, [jobQuery, selectedJob]);

  const handleUpload = async (file: File) => {
    setUploading(true);
    setResult(null);
    try {
      const uploaded = await resumeService.upload(file);
      setResumes(prev => [uploaded, ...prev]);
      setSelectedResumeId(uploaded.id);
      success('Resume uploaded. It will be ready to check in a few seconds.');
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleUpload(file);
  };

  /**
   * Structured parsing runs asynchronously (see resume-service's ResumeService.parseAsync) — a
   * just-uploaded resume may not have parsedData yet. Poll briefly rather than making the
   * candidate manually retry; ats-service's own 409 is still the fallback if this times out.
   */
  const waitForParsing = async (resumeId: string): Promise<void> => {
    for (let attempt = 0; attempt < 15; attempt++) {
      const resume = await resumeService.getResume(resumeId);
      if (resume.parsingStatus !== 'PROCESSING') return;
      setStatusMessage('Analyzing your resume…');
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
  };

  const handleCheck = async () => {
    if (!selectedResumeId || !selectedJob) {
      error('Choose a resume and a job first.');
      return;
    }
    setChecking(true);
    setResult(null);
    setStatusMessage('Checking your resume…');
    try {
      await waitForParsing(selectedResumeId);
      setStatusMessage('Scoring against the job requirements…');
      const res = await atsService.selfCheck(selectedResumeId, selectedJob.id);
      setResult(res);
      setKeywordTab('matched');
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setChecking(false);
      setStatusMessage('');
    }
  };

  const meta = result?.category ? CATEGORY_META[result.category] : undefined;
  const VerdictIcon = meta?.icon ?? Target;

  const matchedRequired = result?.matchedRequiredSkills ?? [];
  const missingRequired = result?.missingRequiredSkills ?? [];
  const matchedPreferred = result?.matchedPreferredSkills ?? [];
  const missingPreferred = result?.missingPreferredSkills ?? [];
  const matchedAll = [...matchedRequired, ...matchedPreferred];

  const keywordTabs: { key: KeywordTabKey; label: string; items: string[]; badgeClass: string; icon: React.ElementType }[] = [
    { key: 'matched', label: `Matched (${matchedAll.length})`, items: matchedAll, badgeClass: 'badge-success', icon: Check },
    { key: 'missing', label: `Missing (${missingRequired.length})`, items: missingRequired, badgeClass: 'badge-danger', icon: X },
    { key: 'suggested', label: `Suggested (${missingPreferred.length})`, items: missingPreferred, badgeClass: 'badge-info', icon: Plus },
  ];
  const activeTab = keywordTabs.find(t => t.key === keywordTab) ?? keywordTabs[0];

  const breakdownCategories: (CategoryScore | undefined)[] = result
    ? [result.requiredSkills, result.preferredSkills, result.experience, result.education, result.projects, result.domain, result.certifications]
    : [];

  return (
    <div className="space-y-6">
      {/* ── Hero ── */}
      <div className="ats-hero">
        <div>
          <div className="ats-hero-eyebrow"><Sparkles size={13} /> Resume Match</div>
          <h1 className="ats-hero-title">Turn Your Resume into Opportunities</h1>
          <p className="ats-hero-subtitle">
            Get an ATS-style match score, a full breakdown, and concrete suggestions to improve
            your resume against any job you're targeting — before you apply.
          </p>
        </div>
        <div className="ats-hero-pills">
          <div className="ats-hero-pill">
            <span className="ats-hero-pill-icon"><BarChart3 size={14} /></span> Deterministic ATS Scoring
          </div>
          <div className="ats-hero-pill">
            <span className="ats-hero-pill-icon"><Target size={14} /></span> Skill Gap Analysis
          </div>
          <div className="ats-hero-pill">
            <span className="ats-hero-pill-icon"><Zap size={14} /></span> Actionable Suggestions
          </div>
        </div>
      </div>

      {/* ── Step 1 + 2 ── */}
      <div className="grid grid-cols-2 gap-4">
        <div className="card p-6">
          <div className="ats-step-card-header">
            <span className="ats-step-num">1</span>
            <div>
              <div className="ats-step-title">Choose Your Resume</div>
              <p className="ats-step-desc">Pick one you've already uploaded, or add a new one.</p>
            </div>
          </div>

          {resumes.length > 0 && (
            <select
              className="form-select w-full mb-3"
              value={selectedResumeId}
              onChange={e => setSelectedResumeId(e.target.value)}
            >
              <option value="">Select a resume…</option>
              {resumes.map(r => (
                <option key={r.id} value={r.id}>{r.title}{r.active ? ' (Active)' : ''}</option>
              ))}
            </select>
          )}

          <label
            className={`file-uploader ${dragOver ? 'drag-over' : ''}`}
            style={{ display: 'block', padding: '1.5rem 1rem' }}
            onDragOver={e => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
          >
            <Upload className="file-uploader-icon" />
            <div className="file-uploader-text">
              {uploading ? 'Uploading…' : (<><strong>Drag &amp; drop your resume here</strong><br />or click to browse</>)}
            </div>
            <div className="file-uploader-hint">PDF, DOC, DOCX</div>
            <input
              type="file"
              accept=".pdf,.doc,.docx"
              hidden
              disabled={uploading}
              onChange={e => { if (e.target.files?.[0]) handleUpload(e.target.files[0]); e.target.value = ''; }}
            />
          </label>
        </div>

        <div className="card p-6">
          <div className="ats-step-card-header">
            <span className="ats-step-num">2</span>
            <div>
              <div className="ats-step-title">Select a Job Role</div>
              <p className="ats-step-desc">Choose the job you're targeting for an accurate match.</p>
            </div>
          </div>
          <div className="relative">
            <div className="input-group">
              <span className="input-icon"><Search size={14} /></span>
              <input
                className="form-input"
                placeholder="Search job title…"
                value={selectedJob ? selectedJob.title : jobQuery}
                onChange={e => { setSelectedJob(null); setJobQuery(e.target.value); }}
              />
            </div>
            {!selectedJob && (jobResults.length > 0 || searchingJobs) && (
              <div
                className="absolute left-0 right-0 border rounded-lg mt-1 overflow-y-auto bg-white shadow-lg"
                style={{ zIndex: 10, maxHeight: '13rem' }}
              >
                {searchingJobs && <div className="px-3 py-2 text-xs text-muted">Searching…</div>}
                {jobResults.map(job => (
                  <button
                    key={job.id}
                    type="button"
                    className="w-full text-left px-3 py-2 text-sm hover:bg-muted border-b"
                    onClick={() => { setSelectedJob(job); setJobResults([]); }}
                  >
                    <div className="font-semibold text-primary">{job.title}</div>
                    <div className="text-xs text-muted">{job.companyName}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div>
        <button
          className="btn btn-primary btn-lg w-full"
          disabled={checking || !selectedResumeId || !selectedJob}
          onClick={handleCheck}
        >
          {checking ? (
            <span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> {statusMessage || 'Analyzing…'}</span>
          ) : (<><Sparkles size={16} /> Analyze My Resume <ChevronRight size={16} /></>)}
        </button>
        <p className="text-xs text-muted text-center mt-2" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.375rem' }}>
          <ShieldCheck size={12} /> Your resume is only used to generate this match score — never shared outside SnapHire.
        </p>
      </div>

      {/* ── Results ── */}
      {result && result.status === 'SCORED' && meta && (
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-6 items-start">
            {/* Score */}
            <div className="card p-6 text-center">
              <h3 className="text-sm font-bold mb-1" style={{ color: 'var(--secondary-700)' }}>Your ATS Score</h3>
              <p className="text-xs text-muted mb-4">Based on our deterministic scoring engine</p>
              <div className="flex justify-center mb-4">
                <ScoreRing score={result.overallScore ?? 0} color={RING_COLOR[result.category!]} />
              </div>
              <span className={`badge ${meta.badgeClass}`}>{meta.badgeLabel}</span>
            </div>

            {/* Breakdown */}
            <div className="card p-6">
              <h3 className="text-sm font-bold flex items-center gap-1.5 mb-4" style={{ color: 'var(--secondary-700)' }}>
                <TrendingUp size={14} className="text-indigo" /> Match Breakdown
              </h3>
              {breakdownCategories.filter((c): c is CategoryScore => !!c).map(c => {
                const pct = c.maxScore > 0 ? (c.score / c.maxScore) * 100 : 0;
                return (
                  <div className="ats-breakdown-row" key={c.label}>
                    <div className="ats-breakdown-row-top">
                      <span className="ats-breakdown-label">{c.label}</span>
                      <span className="ats-breakdown-pct">{Math.round(pct)}%</span>
                    </div>
                    <div className="progress-bar">
                      <div className="progress-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="ats-breakdown-detail">{c.detail}</p>
                  </div>
                );
              })}
            </div>

            {/* Verdict */}
            <div className="card ats-verdict-card p-6">
              <div className="ats-verdict-icon" style={{ background: `var(--${meta.colorName}-100)`, color: `var(--${meta.colorName}-600)` }}>
                <VerdictIcon size={20} />
              </div>
              <h3 className="font-bold text-base text-primary mb-2">{meta.heading}</h3>
              <p className="text-xs text-secondary" style={{ lineHeight: 1.6 }}>{result.recommendation}</p>
              <div className="ats-verdict-stats">
                <div>
                  <div className="ats-verdict-stat-value">{matchedRequired.length}/{matchedRequired.length + missingRequired.length}</div>
                  <div className="ats-verdict-stat-label">Required Skills Matched</div>
                </div>
                <div>
                  <div className="ats-verdict-stat-value">
                    {matchedPreferred.length + missingPreferred.length > 0
                      ? `${matchedPreferred.length}/${matchedPreferred.length + missingPreferred.length}` : '—'}
                  </div>
                  <div className="ats-verdict-stat-label">Preferred Skills Matched</div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 items-start">
            {/* Top Matching Skills */}
            <div className="card p-6">
              <h3 className="text-sm font-bold flex items-center gap-1.5 mb-4" style={{ color: 'var(--secondary-700)' }}>
                <Check size={14} className="text-success" /> Top Matching Skills
              </h3>
              {matchedAll.length > 0 ? (
                <div className="ats-skill-list">
                  {matchedRequired.map(skill => (
                    <div className="ats-skill-item" key={`req-${skill}`}>
                      <span className="ats-skill-item-icon"><Check size={12} /></span>
                      {skill}
                      <span className="ats-skill-item-tag">Required</span>
                    </div>
                  ))}
                  {matchedPreferred.map(skill => (
                    <div className="ats-skill-item" key={`pref-${skill}`}>
                      <span className="ats-skill-item-icon"><Check size={12} /></span>
                      {skill}
                      <span className="ats-skill-item-tag">Preferred</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted italic">No matching skills detected yet.</p>
              )}
            </div>

            {/* Keyword Analysis */}
            <div className="card p-6">
              <h3 className="text-sm font-bold mb-3" style={{ color: 'var(--secondary-700)' }}>Keyword Analysis</h3>
              <div className="tabs mb-3">
                {keywordTabs.map(t => (
                  <button key={t.key} className={`tab ${keywordTab === t.key ? 'active' : ''}`} onClick={() => setKeywordTab(t.key)}>
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {activeTab.items.length === 0 && <span className="text-xs italic text-muted">Nothing in this list.</span>}
                {activeTab.items.map(skill => (
                  <span key={skill} className={`badge ${activeTab.badgeClass}`}>
                    <activeTab.icon size={10} /> {skill}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Quick Suggestions */}
          <div className="card p-6">
            <h3 className="text-sm font-bold flex items-center gap-1.5 mb-3" style={{ color: 'var(--secondary-700)' }}>
              <Sparkles size={14} className="text-indigo" /> Quick Suggestions
            </h3>
            {result.suggestions.map((s, i) => {
              const Icon = suggestionIcon(s);
              return (
                <div className="ats-suggestion-item" key={i}>
                  <span className="ats-suggestion-icon"><Icon size={14} /></span>
                  <p className="ats-suggestion-text">{s}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default AtsSelfCheck;
