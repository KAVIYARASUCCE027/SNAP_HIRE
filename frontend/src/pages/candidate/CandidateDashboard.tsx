import React, { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  FileText, Calendar, Sparkles, MapPin, CheckCircle2, Clock, Check, Bookmark, Briefcase,
  ChevronRight, AlertCircle, XCircle, Award, RotateCcw, type LucideIcon,
} from 'lucide-react';
import {
  PieChart, Pie, Cell, ResponsiveContainer, Radar, RadarChart, PolarGrid, PolarAngleAxis,
} from 'recharts';
import useAuthStore from '../../store/authStore';
import { useSavedJobs } from '../../store/savedJobsStore';
import { useToast } from '../../contexts/ToastContext';
import { applicationService, type Application } from '../../api/applicationService';
import { interviewService, type Interview } from '../../api/interviewService';
import { jobService, type Job } from '../../api/jobService';
import { resumeService, type Resume } from '../../api/resumeService';
import { candidateService, type CompletenessResponse } from '../../api/candidateService';
import CompanyLogo from '../../components/jobs/CompanyLogo';
import { assessResume } from '../../utils/resumeStrength';
import {
  formatApplicationStatus, formatDate, formatEmploymentType, formatExperience, formatRelativeTime,
  formatSalaryRange, formatTime, humanize, isSameMonth, percentOf, timeOfDayGreeting, toDate,
} from '../../utils/format';

const APP_STATUS_STYLE: Record<string, string> = {
  SUBMITTED: 'bg-accent-violet-icon',
  UNDER_REVIEW: 'bg-warning-100 text-warning-600',
  SHORTLISTED: 'bg-success-100 text-success-600',
  HIRED: 'bg-info-100 text-info-600',
  REJECTED: 'bg-danger-100 text-danger-600',
  WITHDRAWN: 'bg-secondary-100 text-secondary-600',
};

/** Donut slices, in pipeline order. Withdrawn only appears once there is one. */
const STATUS_SLICES = [
  { status: 'SUBMITTED', name: 'Applied', color: '#4f46e5' },
  { status: 'UNDER_REVIEW', name: 'Under Review', color: '#eab308' },
  { status: 'SHORTLISTED', name: 'Shortlisted', color: '#22c55e' },
  { status: 'HIRED', name: 'Hired', color: '#0ea5e9' },
  { status: 'REJECTED', name: 'Rejected', color: '#ef4444' },
  { status: 'WITHDRAWN', name: 'Withdrawn', color: '#94a3b8' },
] as const;

const UPCOMING_INTERVIEW_STATUSES = new Set(['SCHEDULED', 'RESCHEDULED', 'RESCHEDULE_REQUESTED', 'IN_PROGRESS']);

/** Profile-completeness sections (candidate-service's wording) mapped to a short, actionable tip. */
const PROFILE_TIPS: Record<string, { title: string; text: string }> = {
  'Basic profile (Headline/Summary)': { title: 'Complete your profile summary', text: 'A headline and summary help recruiters understand you at a glance' },
  Skills: { title: 'Add your skills', text: 'Skills are how jobs get matched to your profile' },
  Experience: { title: 'Add your work experience', text: 'Experience is the first thing most recruiters look at' },
  Education: { title: 'Add your education', text: 'Many roles list education requirements' },
  Projects: { title: 'Showcase your projects', text: 'Projects show recruiters what you can build' },
  'Links (LinkedIn/GitHub/Portfolio)': { title: 'Add your LinkedIn or GitHub', text: 'Links let recruiters see more of your work' },
  Resume: { title: 'Upload your resume for better opportunities', text: 'You need a resume to apply for jobs' },
};
const TIP_STYLES = ['bg-success-100 text-success-600', 'bg-warning-100 text-warning-600', 'bg-primary-100 text-primary-600'];

interface DashboardData {
  applications: Application[];
  totalApplications: number;
  interviews: Interview[];
  latestJobs: Job[];
  resume: Resume | null;
  completeness: CompletenessResponse | null;
  hasProfile: boolean;
  profileSkills: string[];
  jobsById: Record<string, Job>;
  /** Sources that failed for a reason other than "nothing here yet" (404). */
  failedSources: number;
}

interface ActivityEvent {
  key: string;
  at: Date;
  icon: LucideIcon;
  cls: string;
  text: ReactNode;
}

const isNotFound = (reason: unknown) => axios.isAxiosError(reason) && reason.response?.status === 404;

const latestActivityAt = (app: Application): number =>
  Math.max(...[app.appliedAt, app.updatedAt, app.shortlistedAt, app.rejectedAt, app.withdrawnAt]
    .map((d) => toDate(d)?.getTime() ?? 0));

const PanelEmpty: React.FC<{ icon: LucideIcon; title: string; children?: ReactNode }> = ({ icon: Icon, title, children }) => (
  <div className="dashboard-panel-empty">
    <Icon size={22} className="dashboard-panel-empty-icon" />
    <div className="dashboard-panel-empty-title">{title}</div>
    {children}
  </div>
);

const CandidateDashboard: React.FC = () => {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const savedJobs = useSavedJobs();
  const { success, info, warning } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Only ever called with loading already shown (initial state, or by retry below).
  const load = useCallback(async () => {
    const [appsRes, interviewsRes, jobsRes, resumesRes, completenessRes, profileRes] = await Promise.allSettled([
      applicationService.getMyApps(0, 100),
      interviewService.getMyInterviews(0, 50),
      jobService.search({ page: 0, size: 20, status: 'PUBLISHED' }),
      resumeService.getMyResumes(),
      candidateService.getCompleteness(),
      candidateService.getProfile(),
    ]);

    const failedSources = [appsRes, interviewsRes, jobsRes, resumesRes]
      .filter((r) => r.status === 'rejected' && !isNotFound(r.reason)).length;

    const applications = appsRes.status === 'fulfilled' ? appsRes.value.content : [];
    const interviews = interviewsRes.status === 'fulfilled' ? interviewsRes.value.content || [] : [];
    const latestJobs = jobsRes.status === 'fulfilled' ? jobsRes.value.content || [] : [];

    let resume: Resume | null = null;
    if (resumesRes.status === 'fulfilled') {
      const list = resumesRes.value;
      resume = list.find((r) => r.active) ?? list[0] ?? null;
      if (resume && !resume.parsedData && resume.parsingStatus === 'COMPLETED') {
        resume = await resumeService.getResume(resume.id).catch(() => resume);
      }
    }

    const profileSkills = profileRes.status === 'fulfilled'
      ? (profileRes.value.skills || []).map((s) => s.name).filter(Boolean)
      : [];

    // Applications arrive without job titles for candidates, so look up the postings behind the
    // rows this page shows: the most recent applications, the most recently changed ones (for the
    // activity feed), and upcoming interviews.
    const byRecentChange = [...applications].sort((a, b) => latestActivityAt(b) - latestActivityAt(a));
    const jobIds = [
      ...applications.slice(0, 4).map((a) => a.jobId),
      ...byRecentChange.slice(0, 6).map((a) => a.jobId),
      ...interviews.map((i) => i.jobId).slice(0, 6),
    ];
    const jobsById = await jobService.getJobsByIds(jobIds);

    setData({
      applications,
      totalApplications: appsRes.status === 'fulfilled' ? appsRes.value.totalElements : 0,
      interviews,
      latestJobs,
      resume,
      completeness: completenessRes.status === 'fulfilled' ? completenessRes.value : null,
      hasProfile: profileRes.status === 'fulfilled',
      profileSkills,
      jobsById,
      failedSources,
    });
    setIsLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const view = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    const apps = data.applications;
    const countStatus = (status: string) => apps.filter((a) => a.status === status).length;
    const activeInterviews = data.interviews.filter((i) => i.status !== 'CANCELLED');
    const appliedJobIds = new Set(apps.map((a) => a.jobId));
    const jobTitle = (jobId: string) => data.jobsById[jobId]?.title;
    const jobCompany = (jobId: string) => data.jobsById[jobId]?.companyName;

    // Recommended: open roles not yet applied to, ranked by overlap with the candidate's own skills
    // (profile + parsed resume), newest first among equals.
    const candidateSkills = new Set(
      [...data.profileSkills, ...(data.resume?.parsedData?.skills ?? [])].map((s) => s.trim().toLowerCase()),
    );
    const recommended = data.latestJobs
      .filter((job) => !appliedJobIds.has(job.jobId || job.id))
      .map((job, index) => ({
        job,
        index,
        overlap: (job.skills || []).filter((s) => candidateSkills.has(s.trim().toLowerCase())).length,
      }))
      .sort((a, b) => b.overlap - a.overlap || a.index - b.index)
      .slice(0, 3)
      .map((r) => r.job);

    const upcoming = data.interviews
      .filter((i) => UPCOMING_INTERVIEW_STATUSES.has(i.status))
      .filter((i) => (toDate(i.scheduledEnd || i.scheduledStart)?.getTime() ?? 0) >= now.getTime())
      .sort((a, b) => (toDate(a.scheduledStart)?.getTime() ?? 0) - (toDate(b.scheduledStart)?.getTime() ?? 0))
      .slice(0, 2);

    const slices = STATUS_SLICES
      .map((slice) => ({ ...slice, value: countStatus(slice.status) }))
      .filter((slice) => slice.status !== 'WITHDRAWN' || slice.value > 0);
    const donutTotal = slices.reduce((sum, s) => sum + s.value, 0);

    const target = (jobId: string) => {
      const title = jobTitle(jobId);
      const company = jobCompany(jobId);
      if (!title) return <>a job</>;
      return <><strong>{title}</strong>{company && <> at <strong>{company}</strong></>}</>;
    };
    const events: ActivityEvent[] = [];
    apps.forEach((app) => {
      const push = (suffix: string, at: string | undefined, icon: LucideIcon, cls: string, text: ReactNode) => {
        const date = toDate(at);
        if (date) events.push({ key: `${app.id}-${suffix}`, at: date, icon, cls, text });
      };
      push('applied', app.appliedAt, FileText, 'bg-primary-100 text-primary-600', <>You applied for {target(app.jobId)}</>);
      if (app.status === 'UNDER_REVIEW') {
        push('review', app.updatedAt, Clock, 'bg-warning-100 text-warning-600', <>Your application for {target(app.jobId)} is under review</>);
      }
      push('shortlisted', app.shortlistedAt, CheckCircle2, 'bg-success-100 text-success-600', <>You were shortlisted for {target(app.jobId)}</>);
      if (app.status === 'HIRED') {
        push('hired', app.updatedAt, Award, 'bg-success-100 text-success-600', <>You were hired for {target(app.jobId)}</>);
      }
      push('rejected', app.rejectedAt, XCircle, 'bg-secondary-100 text-secondary-600', <>Your application for {target(app.jobId)} was not selected</>);
      push('withdrawn', app.withdrawnAt, XCircle, 'bg-secondary-100 text-secondary-600', <>You withdrew your application for {target(app.jobId)}</>);
    });
    data.interviews.forEach((interview) => {
      const date = toDate(interview.createdAt);
      if (date && interview.status !== 'CANCELLED') {
        events.push({
          key: `${interview.interviewId}-scheduled`,
          at: date,
          icon: Calendar,
          cls: 'bg-info-100 text-info-600',
          text: <>{humanize(interview.roundType)} interview scheduled for {target(interview.jobId)}</>,
        });
      }
    });
    if (data.resume?.parsingStatus === 'COMPLETED') {
      const date = toDate(data.resume.updatedAt || data.resume.createdAt);
      if (date) {
        events.push({
          key: `resume-${data.resume.id}`, at: date, icon: Sparkles, cls: 'bg-success-100 text-success-600',
          text: <>Your resume was analyzed. Check how it matches the jobs you want</>,
        });
      }
    }
    events.sort((a, b) => b.at.getTime() - a.at.getTime());

    const missing = data.completeness?.missingFields ?? [];
    const tips = (data.hasProfile
      ? missing.filter((section) => section !== 'Resume' || !data.resume)
      : ['Basic profile (Headline/Summary)', 'Skills', ...(data.resume ? [] : ['Resume'])]
    )
      .map((section) => PROFILE_TIPS[section])
      .filter(Boolean)
      .slice(0, 3);

    const savedThisMonth = savedJobs.saved.filter((s) => isSameMonth(s.savedAt, now)).length;
    const statCards = [
      { label: 'Applications', value: data.totalApplications, thisMonth: apps.filter((a) => isSameMonth(a.appliedAt, now)).length, icon: FileText, cls: 'bg-primary-100 text-primary-600' },
      { label: 'Shortlisted', value: countStatus('SHORTLISTED'), thisMonth: apps.filter((a) => a.status === 'SHORTLISTED' && isSameMonth(a.shortlistedAt || a.updatedAt, now)).length, icon: CheckCircle2, cls: 'bg-info-100 text-info-600' },
      { label: 'Interviews', value: activeInterviews.length, thisMonth: activeInterviews.filter((i) => isSameMonth(i.createdAt, now)).length, icon: Calendar, cls: 'bg-primary-100 text-primary-600' },
      { label: 'Saved Jobs', value: savedJobs.saved.length, thisMonth: savedThisMonth, icon: Bookmark, cls: 'bg-warning-100 text-warning-600' },
      { label: 'Offers', value: countStatus('HIRED'), thisMonth: apps.filter((a) => a.status === 'HIRED' && isSameMonth(a.updatedAt, now)).length, icon: Award, cls: 'bg-warning-100 text-warning-600' },
    ];

    return {
      recentApps: apps.slice(0, 4),
      recommended,
      upcoming,
      slices,
      donutTotal,
      activity: events.slice(0, 3),
      tips,
      statCards,
      strength: assessResume(data.resume),
    };
  }, [data, savedJobs.saved]);

  const toggleSave = (job: Job) => {
    if (!savedJobs.canSave) { warning('Log in as a candidate to save jobs.'); return; }
    if (savedJobs.toggle(job)) success('Saved to your jobs.');
    else info('Removed from your saved jobs.');
  };

  if (isLoading || !data || !view) {
    return (
      <div className="dashboard-grid max-w-6xl mx-auto">
        <div className="skeleton" style={{ height: '11rem', borderRadius: 'var(--radius-xl)' }} />
        <div className="dashboard-stats-grid">
          {[1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" style={{ height: '6rem', borderRadius: 'var(--radius-xl)' }} />)}
        </div>
      </div>
    );
  }

  const { strength } = view;
  const resumePending = data.resume && !strength && data.resume.parsingStatus === 'PROCESSING';
  const resumeFailed = data.resume && !strength && data.resume.parsingStatus === 'FAILED';
  const strengthBadge = !data.resume
    ? { text: 'No resume', cls: 'badge-secondary' }
    : !strength
      ? { text: resumePending ? 'Analyzing' : 'Unavailable', cls: 'badge-secondary' }
      : { text: strength.label, cls: strength.score >= 60 ? 'badge-success' : strength.score >= 40 ? 'badge-warning' : 'badge-danger' };
  const radarData = (strength?.areas ?? ['Skills', 'Experience', 'Education', 'Projects', 'Achievements'].map((subject) => ({ subject, value: 0 })))
    // "Awards" (certifications + achievements) keeps the radar's left label clear of the copy beside it.
    .map((area) => ({ subject: area.subject === 'Achievements' ? 'Awards' : area.subject, A: area.value, fullMark: 100 }));

  return (
    <div className="dashboard-grid max-w-6xl mx-auto">
      {data.failedSources > 0 && (
        <div className="alert alert-warning">
          <AlertCircle size={18} className="shrink-0" />
          <div className="flex-1">Some of your dashboard couldn't be loaded right now, so a few numbers may be missing.</div>
          <button type="button" onClick={() => { setIsLoading(true); load(); }} className="btn btn-outline btn-sm"><RotateCcw size={14} /> Retry</button>
        </div>
      )}

      <div className="candidate-hero-row">
        <div className="candidate-hero">
          <div className="candidate-hero-content">
            <h1 className="text-2xl font-extrabold mb-2">{timeOfDayGreeting()}, {user?.firstName || 'there'}! 👋</h1>
            <p className="text-secondary mb-6">Take the next step towards your dream career.</p>
            <div className="flex gap-3">
              <Link to="/candidate/jobs" className="btn btn-primary">Find Jobs</Link>
              <Link to="/candidate/resumes" className="btn btn-outline"><FileText size={18} /> {data.resume ? 'Manage Resume' : 'Upload Resume'}</Link>
            </div>
          </div>
          <img src="/dashboard_hero.png" alt="" className="candidate-hero-illustration" />
        </div>

        <div className="card resume-strength-card">
          <div className="dashboard-panel-header">
            <h3 className="dashboard-panel-title">Resume Strength</h3>
            <span className={`badge ${strengthBadge.cls}`}>{strengthBadge.text}</span>
          </div>
          <div className="resume-gauge-row">
            <div className="resume-gauge" style={{ ['--gauge-pct' as string]: `${strength?.score ?? 0}%` } as React.CSSProperties}>
              <div className="resume-gauge-inner">
                <div className="resume-gauge-value">{strength ? strength.score : '—'}</div>
                <div className="resume-gauge-max">/100</div>
              </div>
            </div>
            <div className="resume-strength-list">
              {strength ? (
                <>
                  <div className="font-semibold text-sm text-secondary">{strength.highlights.some((h) => h.ok) ? 'Strengths' : 'To improve'}</div>
                  {strength.highlights.map((h) => (
                    <div key={h.text} className="resume-strength-item">
                      {h.ok
                        ? <CheckCircle2 size={12} className="text-success-500" />
                        : <AlertCircle size={12} className="text-warning-500" />}
                      {h.text}
                    </div>
                  ))}
                </>
              ) : (
                <div className="resume-strength-item" style={{ alignItems: 'flex-start' }}>
                  {!data.resume
                    ? 'Upload a resume to see how complete it is.'
                    : resumePending
                      ? "We're still reading your resume. Check back in a moment."
                      : resumeFailed
                        ? "We couldn't read your resume. Try uploading a text-based PDF."
                        : 'Resume details are not available yet.'}
                </div>
              )}
            </div>
          </div>
          {data.resume ? (
            <Link to="/candidate/ai" className="btn btn-outline w-full" style={{ marginTop: 'auto' }}>
              <Sparkles size={16} /> Improve Your Resume
            </Link>
          ) : (
            <Link to="/candidate/resumes" className="btn btn-outline w-full" style={{ marginTop: 'auto' }}>
              <FileText size={16} /> Upload Resume
            </Link>
          )}
        </div>
      </div>

      <div className="dashboard-stats-grid">
        {view.statCards.map((stat) => (
          <div key={stat.label} className="stat-card" style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
            <span className={`stat-card-icon ${stat.cls}`} style={{ marginBottom: 0 }}><stat.icon size={22} /></span>
            <div>
              <div className="stat-card-label" style={{ marginTop: 0 }}>{stat.label}</div>
              <div className="stat-card-value" style={{ fontSize: '1.375rem' }}>{stat.value}</div>
              <div className={`text-xs font-semibold ${stat.thisMonth > 0 ? 'text-success-600' : 'text-light'}`}>
                {stat.thisMonth > 0 ? `+${stat.thisMonth} this month` : 'None this month'}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="dashboard-mid-grid">
        <div className="card">
          <div className="dashboard-panel-header">
            <h3 className="dashboard-panel-title">Recommended Jobs</h3>
            <Link to="/candidate/jobs" className="text-xs font-semibold text-primary-600">View all</Link>
          </div>
          {view.recommended.length > 0 ? (
            <div className="space-y-4">
              {view.recommended.map((job) => {
                const jobId = job.jobId || job.id;
                const saved = savedJobs.isSaved(jobId);
                const salary = formatSalaryRange(job.minSalary, job.maxSalary, job.currency);
                const experience = formatExperience(job.minExperienceYears, job.maxExperienceYears);
                const employment = formatEmploymentType(job.employmentType);
                return (
                  <div key={jobId} className="job-row">
                    <span className="job-row-logo job-row-logo-box"><CompanyLogo name={job.companyName} size={22} /></span>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between gap-2">
                        <Link to={`/candidate/jobs/${jobId}`} className="font-semibold text-sm app-row-link">
                          <span className="app-row-title">{job.title}</span>
                        </Link>
                        <div className="font-bold text-xs text-right" style={{ whiteSpace: 'nowrap' }}>{salary || 'Salary not disclosed'}</div>
                      </div>
                      <div className="text-xs text-muted mb-2">{job.companyName}</div>
                      {job.location && <div className="text-xs text-muted mb-2 flex items-center gap-1"><MapPin size={10} /> {job.location}</div>}
                      <div className="flex justify-between items-center">
                        <div className="flex gap-2">
                          {employment && <span className="job-row-tag">{employment}</span>}
                          {experience && <span className="job-row-tag">{experience}</span>}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleSave(job)}
                            className={`dashboard-row-action ${saved ? 'is-active' : ''}`}
                            aria-label={saved ? 'Remove from saved jobs' : 'Save job'}
                            aria-pressed={saved}
                            title={saved ? 'Remove from saved jobs' : 'Save job'}
                          >
                            <Bookmark size={14} fill={saved ? 'currentColor' : 'none'} />
                          </button>
                          <button type="button" onClick={() => navigate(`/candidate/jobs/${jobId}`)} className="dashboard-text-btn">Apply Now</button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <PanelEmpty icon={Briefcase} title="No new openings right now">
              <span>Check back soon, or browse every open role.</span>
              <Link to="/candidate/jobs">Browse jobs</Link>
            </PanelEmpty>
          )}
        </div>

        <div className="card">
          <div className="dashboard-panel-header">
            <h3 className="dashboard-panel-title">Recent Applications</h3>
            <Link to="/candidate/applications" className="text-xs font-semibold text-primary-600">View all</Link>
          </div>
          {view.recentApps.length > 0 ? (
            <div className="space-y-4">
              {view.recentApps.map((app) => {
                const job = data.jobsById[app.jobId];
                return (
                  <Link key={app.id} to={`/candidate/applications/${app.id}`} className="app-row app-row-link">
                    <div className="flex gap-3 min-w-0">
                      <span className="job-row-logo job-row-logo-box"><CompanyLogo name={job?.companyName} size={22} /></span>
                      <div className="min-w-0">
                        <div className="font-semibold text-sm app-row-title truncate">{job?.title || 'Job details unavailable'}</div>
                        <div className="text-xs text-muted">{job?.companyName || `Applied ${formatDate(app.appliedAt)}`}</div>
                      </div>
                    </div>
                    <span className={`app-status-badge ${APP_STATUS_STYLE[app.status] || APP_STATUS_STYLE.SUBMITTED}`}>{formatApplicationStatus(app.status)}</span>
                  </Link>
                );
              })}
            </div>
          ) : (
            <PanelEmpty icon={FileText} title="No applications yet">
              <span>Jobs you apply for will show up here.</span>
              <Link to="/candidate/jobs">Find jobs to apply for</Link>
            </PanelEmpty>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <div className="card">
            <div className="dashboard-panel-header">
              <h3 className="dashboard-panel-title">Upcoming Interviews</h3>
              <Link to="/candidate/interviews" className="text-xs font-semibold text-primary-600">View all</Link>
            </div>
            {view.upcoming.length > 0 ? (
              <div className="space-y-4">
                {view.upcoming.map((interview) => {
                  const job = data.jobsById[interview.jobId];
                  return (
                    <div key={interview.interviewId} className="interview-row">
                      <div className="flex gap-3 min-w-0">
                        <span className="job-row-logo-box" style={{ width: 24, height: 24, flexShrink: 0 }}><CompanyLogo name={job?.companyName} size={18} /></span>
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{job?.title || interview.title}</div>
                          {job?.companyName && <div className="text-xs text-muted">{job.companyName}</div>}
                          <span className="job-row-tag" style={{ marginTop: '0.25rem', display: 'inline-block' }}>{humanize(interview.roundType)} Round</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-secondary flex items-center gap-1" style={{ whiteSpace: 'nowrap' }}><Calendar size={12} /> {formatDate(interview.scheduledStart)}</div>
                        <div className="text-xs text-secondary flex items-center gap-1 justify-end mt-1"><Clock size={12} /> {formatTime(interview.scheduledStart)}</div>
                      </div>
                      <Link to="/candidate/interviews" className="dashboard-row-action" aria-label="View interview details" title="View interview details">
                        <ChevronRight size={16} />
                      </Link>
                    </div>
                  );
                })}
              </div>
            ) : (
              <PanelEmpty icon={Calendar} title="No upcoming interviews">
                <span>When a recruiter schedules an interview, it will appear here.</span>
              </PanelEmpty>
            )}
          </div>

          <div className="ai-insights-card">
            <h3 className="font-bold mb-2 flex items-center gap-2"><Sparkles size={16} /> Resume Insights</h3>
            <p className="text-xs mb-4" style={{ color: '#e9d5ff', maxWidth: '9.5rem' }}>
              {strength
                ? 'See how your resume covers what recruiters look for.'
                : data.resume
                  ? "Your resume's breakdown will appear here once it's analyzed."
                  : 'Upload your resume to see what it covers.'}
            </p>
            <Link to={data.resume ? '/candidate/ai' : '/candidate/resumes'} className="text-xs font-semibold" style={{ color: '#fff', marginTop: 'auto' }}>
              {data.resume ? 'View Insights' : 'Upload Resume'} &rarr;
            </Link>
            <div className="ai-insights-radar" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart cx="50%" cy="50%" outerRadius="58%" data={radarData}>
                  <PolarGrid stroke="#6b21a8" />
                  <PolarAngleAxis dataKey="subject" tick={{ fill: '#e9d5ff', fontSize: 8 }} />
                  <Radar name="Resume" dataKey="A" stroke="#c084fc" fill="#c084fc" fillOpacity={0.6} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      <div className="dashboard-mid-grid">
        <div className="card">
          <h3 className="dashboard-panel-title mb-4">Application Status Overview</h3>
          <div className="dashboard-donut-wrap">
            <div className="dashboard-donut-chart" style={{ width: '8.75rem', height: '8.75rem' }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  {view.donutTotal > 0 ? (
                    <Pie data={view.slices} innerRadius={45} outerRadius={65} paddingAngle={2} dataKey="value">
                      {view.slices.map((entry) => <Cell key={entry.status} fill={entry.color} />)}
                    </Pie>
                  ) : (
                    <Pie data={[{ value: 1 }]} innerRadius={45} outerRadius={65} dataKey="value">
                      <Cell fill="var(--border-light)" />
                    </Pie>
                  )}
                </PieChart>
              </ResponsiveContainer>
              <div className="dashboard-donut-center">
                <div className="font-extrabold">{view.donutTotal}</div>
                <div className="dashboard-donut-total-label">Total</div>
              </div>
            </div>
            <div className="dashboard-donut-legend">
              {view.slices.map((slice) => (
                <div key={slice.status} className="dashboard-donut-legend-row">
                  <div className="dashboard-legend-item"><span className="dashboard-legend-dot" style={{ width: '0.5rem', height: '0.5rem', background: slice.color }} /> {slice.name}</div>
                  <div className="flex gap-2">
                    <span className="font-semibold">{slice.value}</span>
                    <span className="text-light" style={{ minWidth: '2.25rem', textAlign: 'right' }}>({percentOf(slice.value, view.donutTotal)}%)</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="dashboard-panel-header">
            <h3 className="dashboard-panel-title">Recent Activity</h3>
          </div>
          {view.activity.length > 0 ? (
            <div className="activity-timeline">
              <div className="activity-timeline-line" />
              {view.activity.map((event) => (
                <div key={event.key} className="activity-timeline-row">
                  <span className={`dashboard-activity-icon ${event.cls}`}><event.icon size={12} /></span>
                  <div>
                    <div className="text-xs text-secondary">{event.text}</div>
                    <div className="dashboard-activity-time mt-1">{formatRelativeTime(event.at)}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <PanelEmpty icon={Clock} title="No activity yet">
              <span>Applications, interviews and resume updates will appear here.</span>
            </PanelEmpty>
          )}
        </div>

        <div className="card">
          <div className="dashboard-panel-header">
            <h3 className="dashboard-panel-title">Profile Tips</h3>
            <Link to="/candidate/profile" className="text-xs font-semibold text-primary-600">View all</Link>
          </div>
          <div className="space-y-5">
            {view.tips.length > 0 ? view.tips.map((tip, index) => (
              <div key={tip.title} className="profile-tip-row">
                <span className={`dashboard-activity-icon ${TIP_STYLES[index % TIP_STYLES.length]}`}>
                  {index === 0 ? <Check size={12} /> : index === 1 ? <FileText size={12} /> : <span style={{ width: 12, height: 12, borderRadius: '50%', border: '2px solid currentColor', display: 'block' }} />}
                </span>
                <div>
                  <div className="text-xs font-semibold">{tip.title}</div>
                  <div className="text-xs text-muted">{tip.text}</div>
                </div>
              </div>
            )) : (
              <div className="profile-tip-row">
                <span className="dashboard-activity-icon bg-success-100 text-success-600"><Check size={12} /></span>
                <div>
                  <div className="text-xs font-semibold">Your profile is complete</div>
                  <div className="text-xs text-muted">Keep it current as your skills and experience grow</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CandidateDashboard;
