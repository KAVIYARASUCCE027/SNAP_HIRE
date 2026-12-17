import React, { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Briefcase, Users, UserCheck, Calendar, Award, ChevronRight, Calendar as CalendarIcon, Rocket,
  TrendingUp, ClipboardList, CheckCircle2, XCircle, Clock, AlertCircle, RotateCcw, type LucideIcon,
} from 'lucide-react';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, PieChart, Pie, Cell,
} from 'recharts';
import useAuthStore from '../../store/authStore';
import { jobService, type Job } from '../../api/jobService';
import { applicationService, type Application } from '../../api/applicationService';
import { interviewService, type Interview } from '../../api/interviewService';
import { recruiterProfileService, type RecruiterProfile } from '../../api/recruiterProfileService';
import { formatRelativeTime, nowMs, percentOf, toDate } from '../../utils/format';

const STATUS_SLICES = [
  { status: 'SUBMITTED', name: 'New', color: '#3b82f6' },
  { status: 'UNDER_REVIEW', name: 'Under Review', color: '#06b6d4' },
  { status: 'SHORTLISTED', name: 'Shortlisted', color: '#6366f1' },
  { status: 'HIRED', name: 'Hired', color: '#10b981' },
  { status: 'REJECTED', name: 'Rejected', color: '#ef4444' },
  { status: 'WITHDRAWN', name: 'Withdrawn', color: '#94a3b8' },
] as const;

const UPCOMING_INTERVIEW_STATUSES = new Set(['SCHEDULED', 'RESCHEDULED', 'RESCHEDULE_REQUESTED', 'IN_PROGRESS']);

/** The fields that make up the recruiter/company profile, for the completion meter. */
const PROFILE_FIELDS: (keyof RecruiterProfile)[] = [
  'firstName', 'lastName', 'phone', 'designation', 'linkedinUrl',
  'companyName', 'companyWebsite', 'companyLogoUrl', 'companyLocation', 'companyDescription', 'industry', 'companySize',
];

const DAY_MS = 86_400_000;
const MAX_APPLICANT_PAGES = 5;

interface DashboardData {
  jobs: Job[];
  applicants: Application[];
  totalApplications: number;
  statusTotals: Record<string, number>;
  interviews: Interview[];
  profile: RecruiterProfile | null;
  failedSources: number;
}

interface ActivityItem {
  key: string;
  at: Date;
  text: string;
  icon: LucideIcon;
  cls: string;
}

const time = (value?: string | null) => toDate(value)?.getTime() ?? 0;

const shortDate = (date: Date, withYear = false) =>
  date.toLocaleDateString(undefined, withYear ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });

const RecruiterDashboard: React.FC = () => {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [rangeDays, setRangeDays] = useState<7 | 30>(7);

  // Only ever called with loading already shown (initial state, or by retry below).
  const load = useCallback(async () => {
    let failedSources = 0;

    const jobsPage = await jobService.getMyJobs(0, 100).catch(() => { failedSources += 1; return null; });
    const jobs = jobsPage?.content ?? [];

    // Recent applicants, newest first — enough pages to cover the 30-day chart (capped).
    const applicants: Application[] = [];
    let totalApplications = 0;
    const thirtyDaysAgo = nowMs() - 30 * DAY_MS;
    for (let page = 0; page < MAX_APPLICANT_PAGES; page += 1) {
      const result = await applicationService.getMyApplicants(page, 100, undefined, 'createdAt', 'DESC')
        .catch(() => { failedSources += 1; return null; });
      if (!result) break;
      applicants.push(...result.content);
      totalApplications = result.totalElements;
      const oldest = result.content[result.content.length - 1];
      if (page + 1 >= result.totalPages || !oldest || time(oldest.appliedAt) < thirtyDaysAgo) break;
    }

    // Exact per-status totals (a one-row page each), so the donut and stats stay accurate however
    // many applications there are.
    const statusEntries = await Promise.all(STATUS_SLICES.map(({ status }) =>
      applicationService.getMyApplicants(0, 1, status)
        .then((p) => [status, p.totalElements] as const)
        .catch(() => [status, applicants.filter((a) => a.status === status).length] as const)));

    const [interviewLists, profile] = await Promise.all([
      Promise.all(jobs.slice(0, 25).map((job) =>
        interviewService.getJobInterviews(job.id, 0, 50).then((p) => p.content || []).catch(() => [] as Interview[]))),
      recruiterProfileService.getMyProfile().catch(() => null),
    ]);

    setData({
      jobs,
      applicants,
      totalApplications,
      statusTotals: Object.fromEntries(statusEntries),
      interviews: interviewLists.flat(),
      profile,
      failedSources,
    });
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const view = useMemo(() => {
    if (!data) return null;
    const now = nowMs();
    const weekAgo = now - 7 * DAY_MS;
    const { applicants, statusTotals } = data;
    const jobTitleById = Object.fromEntries(data.jobs.map((j) => [j.id, j.title]));
    const applicantByAppId = Object.fromEntries(applicants.map((a) => [a.id, a]));

    const upcomingInterviews = data.interviews.filter(
      (i) => UPCOMING_INTERVIEW_STATUSES.has(i.status) && time(i.scheduledEnd || i.scheduledStart) >= now,
    );

    const stats = [
      { key: 'jobs', label: 'Active Jobs', value: data.jobs.filter((j) => j.status === 'PUBLISHED').length, thisWeek: data.jobs.filter((j) => time(j.createdAt) >= weekAgo).length, icon: Briefcase, cls: 'bg-primary-100 text-primary-600' },
      { key: 'apps', label: 'Total Applications', value: data.totalApplications, thisWeek: applicants.filter((a) => time(a.appliedAt) >= weekAgo).length, icon: Users, cls: 'bg-success-100 text-success-600' },
      { key: 'shortlisted', label: 'Shortlisted', value: statusTotals.SHORTLISTED ?? 0, thisWeek: applicants.filter((a) => time(a.shortlistedAt) >= weekAgo).length, icon: UserCheck, cls: 'bg-info-100 text-info-600' },
      { key: 'interviews', label: 'Interviews Scheduled', value: upcomingInterviews.length, thisWeek: data.interviews.filter((i) => i.status !== 'CANCELLED' && time(i.createdAt) >= weekAgo).length, icon: Calendar, cls: 'bg-warning-100 text-warning-600' },
      { key: 'hires', label: 'Hires Made', value: statusTotals.HIRED ?? 0, thisWeek: applicants.filter((a) => a.status === 'HIRED' && time(a.updatedAt) >= weekAgo).length, icon: Award, cls: 'bg-accent-violet-icon' },
    ];

    // Daily applications vs. shortlists over the selected range.
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const days = Array.from({ length: rangeDays }, (_, i) => new Date(startOfToday.getTime() - (rangeDays - 1 - i) * DAY_MS));
    const dayIndex = (value?: string) => {
      const t = time(value);
      if (!t) return -1;
      const d = new Date(t);
      d.setHours(0, 0, 0, 0);
      return Math.round((d.getTime() - days[0].getTime()) / DAY_MS);
    };
    const chart = days.map((d) => ({ day: shortDate(d), applications: 0, shortlisted: 0 }));
    applicants.forEach((a) => {
      const ai = dayIndex(a.appliedAt);
      if (ai >= 0 && ai < rangeDays) chart[ai].applications += 1;
      const si = dayIndex(a.shortlistedAt);
      if (si >= 0 && si < rangeDays) chart[si].shortlisted += 1;
    });
    const rangeLabel = `${shortDate(days[0])} – ${shortDate(days[days.length - 1], true)}`;

    const slices = STATUS_SLICES
      .map((s) => ({ ...s, value: statusTotals[s.status] ?? 0 }))
      .filter((s) => s.status !== 'WITHDRAWN' || s.value > 0);
    const donutTotal = slices.reduce((sum, s) => sum + s.value, 0);

    // Recent activity from real events: status changes on applications, new postings, interviews.
    const activity: ActivityItem[] = [];
    applicants.forEach((a) => {
      const who = a.candidateName || 'A candidate';
      const role = a.jobTitle || jobTitleById[a.jobId] || 'one of your jobs';
      const add = (suffix: string, at: string | undefined, text: string, icon: LucideIcon, cls: string) => {
        const date = toDate(at);
        if (date) activity.push({ key: `${a.id}-${suffix}`, at: date, text, icon, cls });
      };
      add('new', a.appliedAt, `New application received for ${role} from ${who}`, Users, 'bg-info-100 text-info-600');
      const history = a.statusHistory ?? [];
      const changedAt = (status: string) => history.find((h) => h.to === status)?.changedAt;
      if (a.shortlistedAt || changedAt('SHORTLISTED')) add('shortlisted', a.shortlistedAt || changedAt('SHORTLISTED'), `You shortlisted ${who} for ${role}`, UserCheck, 'bg-success-100 text-success-600');
      if (a.status === 'HIRED') add('hired', changedAt('HIRED') || a.updatedAt, `${who} was hired for ${role}`, CheckCircle2, 'bg-info-100 text-info-600');
      if (a.rejectedAt) add('rejected', a.rejectedAt, `${who}'s application for ${role} was declined`, XCircle, 'bg-secondary-100 text-secondary-600');
      if (a.withdrawnAt) add('withdrawn', a.withdrawnAt, `${who} withdrew their application for ${role}`, XCircle, 'bg-secondary-100 text-secondary-600');
    });
    data.jobs.forEach((j) => {
      const date = toDate(j.createdAt);
      if (date) activity.push({ key: `job-${j.id}`, at: date, text: `New job posted: ${j.title}`, icon: Briefcase, cls: 'bg-warning-100 text-warning-600' });
    });
    data.interviews.forEach((i) => {
      const date = toDate(i.createdAt);
      if (!date || i.status === 'CANCELLED') return;
      const name = applicantByAppId[i.applicationId]?.candidateName;
      const role = jobTitleById[i.jobId] || 'one of your jobs';
      activity.push({
        key: `interview-${i.interviewId}`, at: date, icon: Calendar, cls: 'bg-primary-100 text-primary-600',
        text: name ? `Interview scheduled with ${name} for ${role}` : `Interview scheduled for ${role}`,
      });
    });
    activity.sort((a, b) => b.at.getTime() - a.at.getTime());

    // Top jobs by applications received (from the applicants loaded above).
    const perJob = new Map<string, { apps: number; shortlisted: number; hires: number }>();
    applicants.forEach((a) => {
      const row = perJob.get(a.jobId) ?? { apps: 0, shortlisted: 0, hires: 0 };
      row.apps += 1;
      if (a.status === 'SHORTLISTED' || a.status === 'HIRED' || a.shortlistedAt) row.shortlisted += 1;
      if (a.status === 'HIRED') row.hires += 1;
      perJob.set(a.jobId, row);
    });
    const interviewsPerJob = new Map<string, number>();
    data.interviews.filter((i) => i.status !== 'CANCELLED').forEach((i) => interviewsPerJob.set(i.jobId, (interviewsPerJob.get(i.jobId) ?? 0) + 1));
    const topJobs = data.jobs
      .map((job) => ({ job, ...(perJob.get(job.id) ?? { apps: 0, shortlisted: 0, hires: 0 }), interviews: interviewsPerJob.get(job.id) ?? 0 }))
      .sort((a, b) => b.apps - a.apps || time(b.job.createdAt) - time(a.job.createdAt))
      .slice(0, 5);

    const filled = data.profile ? PROFILE_FIELDS.filter((f) => String(data.profile?.[f] ?? '').trim() !== '').length : 0;
    const profilePct = percentOf(filled, PROFILE_FIELDS.length);

    const awaitingReview = statusTotals.SUBMITTED ?? 0;
    const shortlistedCount = statusTotals.SHORTLISTED ?? 0;
    const suggestions: { title: string; text: string; icon: LucideIcon; cls: string; to: string }[] = [
      { title: 'Post a new job', text: 'Reach more candidates with a fresh posting', icon: TrendingUp, cls: 'bg-success-100 text-success-600', to: '/recruiter/jobs/create' },
      { title: 'Review new applications', text: awaitingReview > 0 ? `${awaitingReview} waiting for your review` : 'You are all caught up', icon: Users, cls: 'bg-info-100 text-info-600', to: '/recruiter/applications' },
      { title: 'Create a skills assessment', text: 'Screen candidates with coding and MCQ tests', icon: ClipboardList, cls: 'bg-warning-100 text-warning-600', to: '/recruiter/assessments/new' },
      { title: 'Schedule interviews', text: shortlistedCount > 0 ? `${shortlistedCount} shortlisted ${shortlistedCount === 1 ? 'candidate' : 'candidates'} to meet` : 'Line up your shortlisted candidates', icon: Calendar, cls: 'bg-accent-violet-icon', to: '/recruiter/interviews' },
    ];

    return { stats, chart, rangeLabel, slices, donutTotal, activity: activity.slice(0, 5), topJobs, profilePct, hasProfile: !!data.profile, suggestions };
  }, [data, rangeDays]);

  const recruiterName = user?.firstName || 'there';

  if (loading || !data || !view) {
    return (
      <div className="dashboard-grid max-w-6xl mx-auto">
        <div className="skeleton" style={{ height: '3.5rem', borderRadius: 'var(--radius-lg)' }} />
        <div className="dashboard-stats-grid">
          {[1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" style={{ height: '8rem', borderRadius: 'var(--radius-xl)' }} />)}
        </div>
        <div className="dashboard-mid-grid">
          {[1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: '16rem', borderRadius: 'var(--radius-xl)' }} />)}
        </div>
      </div>
    );
  }

  const emptyPanel = (icon: LucideIcon, title: string, text: ReactNode) => {
    const Icon = icon;
    return (
      <div className="dashboard-panel-empty">
        <Icon size={22} className="dashboard-panel-empty-icon" />
        <div className="dashboard-panel-empty-title">{title}</div>
        {text}
      </div>
    );
  };

  return (
    <div className="dashboard-grid max-w-6xl mx-auto">
      {data.failedSources > 0 && (
        <div className="alert alert-warning">
          <AlertCircle size={18} className="shrink-0" />
          <div className="flex-1">Some dashboard data couldn't be loaded right now, so a few numbers may be missing.</div>
          <button type="button" onClick={() => { setLoading(true); load(); }} className="btn btn-outline btn-sm"><RotateCcw size={14} /> Retry</button>
        </div>
      )}

      <div className="dashboard-header-row">
        <div>
          <h1 className="text-2xl font-extrabold">Dashboard</h1>
          <p className="text-muted mt-1">Welcome back, {recruiterName}! Here's what's happening with your hiring.</p>
        </div>
        <div className="dashboard-date-pill">
          <CalendarIcon size={16} className="text-muted" />
          <span>{view.rangeLabel}</span>
        </div>
      </div>

      <div className="dashboard-stats-grid">
        {view.stats.map((stat) => (
          <div key={stat.key} className="stat-card">
            <div className={`stat-card-icon ${stat.cls}`}><stat.icon size={20} /></div>
            <div className="stat-card-value">{stat.value}</div>
            <div className="stat-card-label">{stat.label}</div>
            {stat.thisWeek > 0 ? (
              <div className="stat-card-change text-success-600">
                +{stat.thisWeek} <span className="text-light font-normal">this week</span>
              </div>
            ) : (
              <div className="stat-card-change text-light font-normal">No change this week</div>
            )}
          </div>
        ))}
      </div>

      <div className="dashboard-mid-grid">
        <div className="card">
          <div className="dashboard-panel-header">
            <h3 className="dashboard-panel-title">Applications Overview</h3>
            <select
              className="form-select"
              style={{ fontSize: '0.75rem', padding: '0.25rem 1.75rem 0.25rem 0.5rem', width: 'auto' }}
              value={rangeDays}
              onChange={(e) => setRangeDays(Number(e.target.value) === 30 ? 30 : 7)}
              aria-label="Chart period"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
            </select>
          </div>
          <div className="dashboard-legend">
            <div className="dashboard-legend-item"><span className="dashboard-legend-dot" style={{ background: '#6366f1' }} /> Applications</div>
            <div className="dashboard-legend-item"><span className="dashboard-legend-dot" style={{ background: '#a5b4fc' }} /> Shortlisted</div>
          </div>
          <div style={{ width: '100%', height: 200 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={view.chart}>
                <XAxis dataKey="day" stroke="var(--secondary-400)" fontSize={11} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                <YAxis stroke="var(--secondary-400)" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} width={28} />
                <Tooltip
                  contentStyle={{ background: 'var(--bg-surface)', border: '1px solid var(--border-color)', borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: 'var(--text-primary)', fontWeight: 600 }}
                />
                <Line type="monotone" dataKey="applications" name="Applications" stroke="#6366f1" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="shortlisted" name="Shortlisted" stroke="#a5b4fc" strokeWidth={2} strokeDasharray="3 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <h3 className="dashboard-panel-title mb-4">Applications by Status</h3>
          <div className="dashboard-donut-wrap">
            <div className="dashboard-donut-chart">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  {view.donutTotal > 0 ? (
                    <Pie data={view.slices} innerRadius={45} outerRadius={65} paddingAngle={3} dataKey="value">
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
                <span className="dashboard-donut-total-label">Total</span>
                <span className="dashboard-donut-total-value">{view.donutTotal}</span>
              </div>
            </div>
            <div className="dashboard-donut-legend">
              {view.slices.map((item) => (
                <div key={item.status} className="dashboard-donut-legend-row">
                  <div className="dashboard-legend-item"><span className="dashboard-legend-dot" style={{ width: '0.5rem', height: '0.5rem', background: item.color }} /> {item.name}</div>
                  <span className="font-bold">{item.value} <span className="text-light font-normal">({percentOf(item.value, view.donutTotal)}%)</span></span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="dashboard-panel-header">
            <h3 className="dashboard-panel-title">Recent Activities</h3>
            <Link to="/recruiter/applications" className="text-xs font-semibold text-primary-600">View all</Link>
          </div>
          {view.activity.length > 0 ? (
            <div className="space-y-4">
              {view.activity.map((act) => (
                <div key={act.key} className="dashboard-activity-row">
                  <span className={`dashboard-activity-icon ${act.cls}`}><act.icon size={14} /></span>
                  <div className="flex-1">
                    <p className="dashboard-activity-text">{act.text}</p>
                    <span className="dashboard-activity-time">{formatRelativeTime(act.at)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : emptyPanel(Clock, 'No activity yet', <span>New applications and status changes will show up here.</span>)}
        </div>
      </div>

      <div className="dashboard-mid-grid dashboard-bottom-grid">
        <div className="card">
          <div className="dashboard-panel-header">
            <h3 className="dashboard-panel-title">Top Performing Jobs</h3>
            <Link to="/recruiter/jobs" className="text-xs font-semibold text-primary-600">View all</Link>
          </div>
          {view.topJobs.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th>Job Title</th>
                    <th className="text-center">Applications</th>
                    <th className="text-center">Shortlisted</th>
                    <th className="text-center">Interviews</th>
                    <th className="text-center">Hires</th>
                  </tr>
                </thead>
                <tbody>
                  {view.topJobs.map((row) => (
                    <tr key={row.job.id}>
                      <td className="font-semibold">
                        <Link to={`/recruiter/jobs/${row.job.id}/applications`} className="flex items-center gap-2 app-row-link" title={`View applications for ${row.job.title}`}>
                          <span
                            style={{ width: 6, height: 6, borderRadius: '50%', flexShrink: 0, background: row.job.status === 'PUBLISHED' ? 'var(--success-500)' : 'var(--secondary-300)' }}
                            title={row.job.status === 'PUBLISHED' ? 'Open' : 'Not open'}
                          />
                          <span className="app-row-title">{row.job.title}</span>
                        </Link>
                      </td>
                      <td className="text-center text-secondary">{row.apps}</td>
                      <td className="text-center text-secondary">{row.shortlisted}</td>
                      <td className="text-center text-secondary">{row.interviews}</td>
                      <td className="text-center text-secondary">{row.hires}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : emptyPanel(Briefcase, 'No jobs posted yet', <Link to="/recruiter/jobs/create">Post your first job</Link>)}
        </div>

        <div className="card">
          <h3 className="dashboard-panel-title mb-4">Recommended For You</h3>
          <div className="space-y-3">
            {view.suggestions.map((s) => (
              <button key={s.title} type="button" onClick={() => navigate(s.to)} className="dashboard-suggestion-row">
                <div className="flex items-center gap-3">
                  <span className={`dashboard-suggestion-icon ${s.cls}`}><s.icon size={18} /></span>
                  <div>
                    <h4 className="dashboard-suggestion-title">{s.title}</h4>
                    <p className="dashboard-suggestion-text">{s.text}</p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-light" />
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="dashboard-tip-card">
            <span className="dashboard-tip-icon"><Rocket size={24} /></span>
            <div className="flex-1">
              <h4 className="font-bold text-sm">Make your job posts stand out!</h4>
              <p className="text-xs text-muted my-1" style={{ lineHeight: 1.4 }}>Add skills, benefits, and responsibilities to attract the right candidates.</p>
              <button type="button" onClick={() => navigate('/recruiter/jobs/create')} className="btn btn-outline btn-xs">Create a Job Post</button>
            </div>
          </div>

          <div className="card">
            <div className="dashboard-panel-header mb-2">
              <h4 className="font-bold text-sm">Profile Completion</h4>
              <span className="text-xs font-bold text-primary-600">{view.hasProfile ? `${view.profilePct}% Complete` : 'Not started'}</span>
            </div>
            <div className="progress-bar mb-3">
              <div className="progress-bar-fill" style={{ width: `${view.profilePct}%` }} />
            </div>
            <p className="text-xs text-muted mb-3" style={{ lineHeight: 1.4 }}>
              {view.profilePct >= 100
                ? 'Your company profile is complete. Nice work!'
                : 'Complete your company profile to attract better candidates.'}
            </p>
            {view.profilePct < 100 && (
              <Link to="/recruiter/company" className="text-xs font-bold text-primary-600 inline-flex items-center gap-1">
                Complete now <ChevronRight size={13} />
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default RecruiterDashboard;
