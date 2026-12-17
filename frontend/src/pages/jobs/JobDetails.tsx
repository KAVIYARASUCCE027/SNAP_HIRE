import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  MapPin, Briefcase, Clock, DollarSign, IndianRupee, CheckCircle2,
  BookmarkPlus, Share2, ArrowRight, FileText, ChevronRight,
  Bookmark, Heart, AlertCircle,
} from 'lucide-react';
import { jobService } from '../../api/jobService';
import { applicationService } from '../../api/applicationService';
import type { Job } from '../../api/jobService';
import useAuthStore from '../../store/authStore';
import { useSavedJobs } from '../../store/savedJobsStore';
import { useToast } from '../../contexts/ToastContext';
import { getErrorMessage } from '../../api/client';
import ApplyJobModal from '../../components/jobs/ApplyJobModal';
import CompanyLogo from '../../components/jobs/CompanyLogo';
import { formatEmploymentType, formatExperience, formatSalaryRange } from '../../utils/format';

/* ─── SVG Illustration ─── */
const PersonCodingIllustration = () => (
  <svg width="110" height="90" viewBox="0 0 160 130" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="40" y="80" width="8" height="40" rx="3" fill="#cbd5e1" />
    <rect x="35" y="65" width="18" height="20" rx="4" fill="#64748b" />
    <path d="M 30 45 Q 25 65 32 80 L 50 80 Q 45 65 42 45 Z" fill="#475569" />
    <rect x="50" y="80" width="85" height="6" rx="2" fill="#94a3b8" />
    <rect x="58" y="86" width="6" height="35" rx="2" fill="#cbd5e1" />
    <rect x="122" y="86" width="6" height="35" rx="2" fill="#cbd5e1" />
    <path d="M 45 73 C 45 57 55 47 68 47 C 80 47 88 57 88 73 Z" fill="#312e81" />
    <path d="M 60 47 L 68 57 L 76 47 Z" fill="#e0e7ff" />
    <path d="M 52 60 Q 65 67 75 70" stroke="#fbbf24" strokeWidth="5.5" strokeLinecap="round" />
    <path d="M 78 60 Q 85 67 92 70" stroke="#fbbf24" strokeWidth="5.5" strokeLinecap="round" />
    <circle cx="68" cy="35" r="12" fill="#fbbf24" />
    <path d="M 57 33 C 57 23 64 20 70 20 C 78 20 81 25 81 33 C 76 29 70 29 65 33 Z" fill="#1e1b4b" />
    <rect x="75" y="67" width="30" height="14" rx="2" fill="#475569" />
    <path d="M 79 69 L 101 69 L 99 79 L 81 79 Z" fill="#818cf8" />
    <rect x="70" y="79" width="40" height="3" rx="1.5" fill="#cbd5e1" />
    <circle cx="108" cy="40" r="3" fill="#6366f1" />
    <circle cx="122" cy="50" r="2" fill="#a855f7" />
    <circle cx="94" cy="30" r="2.5" fill="#3b82f6" />
    <path d="M 112 28 L 115 34 L 109 34 Z" fill="#fbbf24" />
  </svg>
);

const TABS = ['Overview', 'Responsibilities', 'Requirements', 'Benefits', 'About Company'];

const JobDetails: React.FC = () => {
  const { jobId } = useParams<{ jobId: string }>();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isAuthenticated, user } = useAuthStore();
  const { success, warning, info } = useToast();
  const savedJobs = useSavedJobs();
  // Keep candidates inside their workspace: links back to the job list stay under /candidate.
  const jobsBasePath = pathname.startsWith('/candidate') ? '/candidate/jobs' : '/jobs';

  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasApplied, setHasApplied] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [showApplyModal, setShowApplyModal] = useState(false);

  useEffect(() => {
    if (jobId) { fetchJobDetails(); checkApplicationStatus(); }
  }, [jobId]);

  const fetchJobDetails = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await jobService.getJob(jobId!);
      setJob(data);
    } catch (err) {
      // A real fetch failure is shown as a real error — a candidate must never see an invented
      // job posting standing in for one the backend genuinely couldn't return.
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const checkApplicationStatus = async () => {
    if (!isAuthenticated || user?.role !== 'CANDIDATE') return;
    try {
      const apps = await applicationService.getMyApps(0, 100);
      const list = (apps as any).content || apps;
      if (Array.isArray(list)) setHasApplied(list.some((a: any) => a.jobId === jobId));
    } catch { /* ignore */ }
  };

  const handleApply = () => {
    if (!isAuthenticated) { navigate('/login', { state: { from: { pathname: `/jobs/${jobId}` } } }); return; }
    if (user?.role !== 'CANDIDATE') { warning('Only candidates can apply.'); return; }
    setShowApplyModal(true);
  };

  const handleSave = () => {
    if (!job) return;
    if (!savedJobs.canSave) { warning('Log in as a candidate to save jobs.'); return; }
    if (savedJobs.toggle(job)) success('Saved to your jobs.');
    else info('Removed from your saved jobs.');
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/jobs/${jobId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: job ? `${job.title} at ${job.companyName}` : 'Job on SnapHire', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      success('Job link copied to your clipboard.');
    } catch (err) {
      // Closing the native share sheet rejects with AbortError, which isn't a failure.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      warning("Couldn't copy the link. You can copy it from the address bar instead.");
    }
  };

  if (loading) {
    return (
      <div className="job-details-page flex justify-center" style={{ paddingTop: '4rem' }}>
        <div className="skeleton" style={{ width: '100%', maxWidth: '75rem', height: '20rem', borderRadius: 'var(--radius-xl)' }} />
      </div>
    );
  }

  if (loadError || !job) {
    return (
      <div className="job-details-page">
        <div className="empty-state card p-12" style={{ maxWidth: '32rem', margin: '4rem auto' }}>
          <AlertCircle className="empty-state-icon" />
          <div className="empty-state-title">Couldn't load this job</div>
          <div className="empty-state-text">{loadError || 'This job posting may have been removed.'}</div>
          <div className="flex gap-3 mt-2">
            <button onClick={fetchJobDetails} className="btn btn-outline">Try Again</button>
            <Link to={jobsBasePath} className="btn btn-primary">Back to Jobs</Link>
          </div>
        </div>
      </div>
    );
  }

  const skills = job.skills?.length ? job.skills : [];
  const responsibilities = job.responsibilities?.length ? job.responsibilities : [];
  const qualifications = job.qualifications?.length ? job.qualifications : [];
  const saved = savedJobs.isSaved(job.id);
  const companyLabel = job.companyName || 'this company';
  const employmentLabel = formatEmploymentType(job.employmentType) || 'Not specified';
  const experienceLabel = formatExperience(job.minExperienceYears, job.maxExperienceYears) || 'Any experience';
  const salaryLabel = formatSalaryRange(job.minSalary, job.maxSalary, job.currency) || 'Not disclosed';
  const isRupee = !job.currency || ['₹', 'INR', 'RS', 'RS.'].includes(job.currency.trim().toUpperCase());
  const SalaryIcon = isRupee ? IndianRupee : DollarSign;
  const aiMatchPath = user?.role === 'CANDIDATE' ? '/candidate/ai' : '/register/candidate';

  return (
    <div className="job-details-page">
      <div className="job-marketplace-blob" aria-hidden="true" />

      <div className="job-details-layout">
        <div className="job-details-promo-col">
          <div className="card job-details-promo-card">
            <div className="flex justify-center mb-2"><PersonCodingIllustration /></div>
            <div className="font-bold text-sm mb-2">Build your future with the right job</div>
            <p className="text-xs text-muted mb-5">See how well your resume matches roles like this one</p>
            <button type="button" onClick={() => navigate(aiMatchPath)} className="btn btn-primary w-full btn-sm">
              Check Your Match <ArrowRight size={13} />
            </button>
          </div>
        </div>

        <div className="job-details-main-col">
          <div className="job-breadcrumb">
            <Link to={jobsBasePath} className="text-muted">Find Jobs</Link>
            <ChevronRight size={13} className="text-light" style={{ display: 'inline', margin: '0 0.25rem' }} />
            <span className="text-primary">{job.title}</span>
          </div>

          <div className="card p-6">
            <div className="flex gap-4 items-start">
              <div className="job-card-logo-box" style={{ width: '3.5rem', height: '3.5rem' }}><CompanyLogo name={job.companyName} /></div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1 mb-1">
                  <span className="text-sm font-semibold text-secondary">{job.companyName}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="#3b82f6" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
                </div>
                <h1 className="job-details-title">{job.title}</h1>
                <div className="flex flex-wrap items-center gap-4">
                  <span className="job-card-meta-item"><MapPin size={13} className="text-light" /> {job.location || 'Location not specified'}</span>
                  <span className="job-card-meta-item"><Briefcase size={13} className="text-light" /> {employmentLabel}</span>
                  <span className="job-card-meta-item"><Clock size={13} className="text-light" /> {experienceLabel}</span>
                  <span className="job-card-meta-item job-card-meta-item-strong"><SalaryIcon size={13} className="text-light" /> {salaryLabel}</span>
                </div>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                <button type="button" onClick={handleSave} aria-pressed={saved} className={`btn btn-sm ${saved ? 'btn-primary' : 'btn-outline'}`}>
                  <BookmarkPlus size={15} /> {saved ? 'Saved' : 'Save Job'}
                </button>
                <button type="button" onClick={handleShare} className="btn btn-outline btn-sm btn-icon" aria-label="Share this job" title="Share this job"><Share2 size={15} /></button>
              </div>
            </div>

            {skills.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-4">
                {skills.slice(0, 6).map((skill) => <span key={skill} className="filter-skill-chip" style={{ background: 'var(--bg-accent)', color: 'var(--primary-600)', borderColor: 'var(--primary-100)' }}>{skill}</span>)}
                {skills.length > 6 && <span className="text-xs text-light" style={{ padding: '0.3125rem 0.5rem' }}>+{skills.length - 6} more</span>}
              </div>
            )}

            <div className="tabs mt-6" style={{ marginBottom: '-1px' }}>
              {TABS.map((tab) => {
                const key = tab.toLowerCase();
                return <button key={tab} onClick={() => setActiveTab(key)} className={`tab ${activeTab === key ? 'active' : ''}`}>{tab}</button>;
              })}
            </div>
          </div>

          <div className="job-details-sub-grid">
            <div className="flex-1 min-w-0">
              <div className="card p-7 space-y-7">
                {activeTab === 'overview' && (
                  <section>
                    <h2 className="job-details-section-title">Job Description</h2>
                    <p className="text-sm text-secondary" style={{ lineHeight: 1.75 }}>
                      {job.description || 'No description was provided for this role.'}
                    </p>
                  </section>
                )}

                {activeTab === 'responsibilities' && (
                  <section>
                    <h2 className="job-details-section-title">Key Responsibilities</h2>
                    {responsibilities.length > 0 ? (
                      <ul className="job-details-list">
                        {responsibilities.map((r, i) => <li key={i}>{r}</li>)}
                      </ul>
                    ) : <p className="text-sm text-muted">No responsibilities were listed for this role.</p>}
                  </section>
                )}

                {activeTab === 'requirements' && (
                  <>
                    <section>
                      <h2 className="job-details-section-title">Required Skills</h2>
                      {skills.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {skills.map((s) => <span key={s} className="filter-skill-chip" style={{ background: 'var(--bg-accent)', color: 'var(--primary-600)', borderColor: 'var(--primary-100)' }}>{s}</span>)}
                        </div>
                      ) : <p className="text-sm text-muted">No specific skills were listed.</p>}
                    </section>
                    <section>
                      <h2 className="job-details-section-title">Qualifications</h2>
                      {qualifications.length > 0 ? (
                        <ul className="job-details-list">
                          {qualifications.map((q, i) => <li key={i}>{q}</li>)}
                        </ul>
                      ) : <p className="text-sm text-muted">No specific qualifications were listed.</p>}
                    </section>
                  </>
                )}

                {activeTab === 'benefits' && (
                  <section>
                    <h2 className="job-details-section-title">Benefits</h2>
                    {/* Postings carry no benefits field yet. Listing "typical" perks here told
                        candidates every employer offers stock options and insurance. */}
                    <div className="job-details-benefit-row">
                      <span className="job-details-benefit-icon"><Heart size={14} /></span>
                      <span className="text-sm text-secondary">
                        Benefits haven't been listed for this role yet. You can ask the recruiter about them during the hiring process.
                      </span>
                    </div>
                  </section>
                )}

                {activeTab === 'about company' && (
                  <section>
                    <div className="flex items-center gap-3 mb-3">
                      <div className="job-card-logo-box" style={{ width: '2.5rem', height: '2.5rem' }}><CompanyLogo name={job.companyName} size={22} /></div>
                      <h2 className="job-details-section-title" style={{ marginBottom: 0 }}>About {companyLabel}</h2>
                    </div>
                    <p className="text-sm text-secondary" style={{ lineHeight: 1.75 }}>
                      A company profile for {companyLabel} isn't available yet.
                    </p>
                  </section>
                )}
              </div>
            </div>

            <div className="job-details-meta-col">
              <div className="card p-5">
                {[
                  { icon: Briefcase, label: 'Job Type', value: employmentLabel },
                  { icon: FileText, label: 'Experience Level', value: experienceLabel },
                  { icon: SalaryIcon, label: 'Salary Range', value: salaryLabel },
                  { icon: MapPin, label: 'Location', value: job.location || 'Not specified' },
                ].map(({ icon: Icon, label, value }) => (
                  <div key={label} className="job-details-meta-row">
                    <span className="job-details-meta-icon"><Icon size={15} /></span>
                    <div>
                      <div className="text-xs text-light">{label}</div>
                      <div className="text-sm font-semibold">{value}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="job-details-sidebar-col">
          <div className="card p-4 flex flex-col gap-3">
            <button type="button" onClick={handleApply} disabled={hasApplied} className={`btn btn-lg ${hasApplied ? 'btn-outline' : 'btn-primary'}`}>
              {hasApplied ? <><CheckCircle2 size={16} /> Applied</> : <>Apply Now <ArrowRight size={16} /></>}
            </button>
            <button type="button" onClick={handleSave} aria-pressed={saved} className="btn btn-outline">
              <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} /> {saved ? 'Saved' : 'Save Job'}
            </button>

            {hasApplied && (
              <div className="job-details-applied-note">
                <div className="flex gap-2 items-start mb-3">
                  <span className="job-details-applied-icon"><CheckCircle2 size={14} /></span>
                  <div>
                    <div className="text-sm font-bold">Application submitted</div>
                    <div className="text-xs text-muted">You've applied for this job. Track its progress in My Applications.</div>
                  </div>
                </div>
                <Link to="/candidate/applications" className="btn btn-outline btn-sm w-full">View Application <ArrowRight size={13} /></Link>
              </div>
            )}
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="job-card-logo-box" style={{ width: '2.5rem', height: '2.5rem' }}><CompanyLogo name={job.companyName} size={22} /></div>
                <span className="font-bold text-sm">{job.companyName || 'Company'}</span>
              </div>
              <Link
                to={job.companyName ? `${jobsBasePath}?keyword=${encodeURIComponent(job.companyName)}` : jobsBasePath}
                className="text-xs font-semibold text-primary-600"
              >
                View all jobs
              </Link>
            </div>
            <p className="text-sm text-secondary" style={{ lineHeight: 1.65 }}>
              More details about {companyLabel} aren't available yet.
            </p>
          </div>
        </div>
      </div>

      <ApplyJobModal
        open={showApplyModal}
        jobId={jobId!}
        jobTitle={job.title}
        onClose={() => setShowApplyModal(false)}
        onApplied={() => {
          setShowApplyModal(false);
          setHasApplied(true);
          success('Your application has been submitted.');
        }}
        onAlreadyApplied={() => {
          setShowApplyModal(false);
          setHasApplied(true);
          warning("You've already applied for this job.");
        }}
      />
    </div>
  );
};

export default JobDetails;
