import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, SlidersHorizontal, Briefcase, Clock, Users, Calendar, FileCheck, MapPin, ChevronRight,
  ChevronLeft, Bookmark, MoreVertical, Check, AlertCircle, RotateCcw, ExternalLink, FileText, X,
} from 'lucide-react';
import { applicationService, type Application } from '../../../api/applicationService';
import { interviewService, type Interview } from '../../../api/interviewService';
import { jobService, type Job } from '../../../api/jobService';
import { resumeService, type Resume } from '../../../api/resumeService';
import { getErrorMessage } from '../../../api/client';
import { useToast } from '../../../contexts/ToastContext';
import { useSavedJobs } from '../../../store/savedJobsStore';
import CompanyLogo from '../../../components/jobs/CompanyLogo';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import {
  formatApplicationStatus, formatDate, formatDateTime, formatEmploymentType, formatRelativeTime,
  formatSalaryRange, humanize, isSameMonth, nowMs, toDate,
} from '../../../utils/format';

const PAGE_SIZE = 6;
const DETAIL_TABS = ['Overview', 'Timeline', 'Job Details', 'Documents'];
const ACTIVE_INTERVIEW_STATUSES = new Set(['SCHEDULED', 'RESCHEDULED', 'RESCHEDULE_REQUESTED', 'IN_PROGRESS', 'COMPLETED']);
const FINAL_STATUSES = new Set(['HIRED', 'REJECTED', 'WITHDRAWN']);

/** What the list shows: the application status, or "Interview Scheduled" while an interview is booked. */
type DisplayStatus = Application['status'] | 'INTERVIEW';

const STATUS_CHIP: Record<DisplayStatus, { label: string; color: string; bg: string }> = {
  SUBMITTED: { label: 'Applied', color: '#6366f1', bg: '#e0e7ff' },
  UNDER_REVIEW: { label: 'Under Review', color: '#f59e0b', bg: '#fef3c7' },
  SHORTLISTED: { label: 'Shortlisted', color: '#10b981', bg: '#d1fae5' },
  INTERVIEW: { label: 'Interview Scheduled', color: '#3b82f6', bg: '#dbeafe' },
  HIRED: { label: 'Hired', color: '#15803d', bg: '#dcfce7' },
  REJECTED: { label: 'Rejected', color: '#dc2626', bg: '#fee2e2' },
  WITHDRAWN: { label: 'Withdrawn', color: '#64748b', bg: '#f1f5f9' },
};

const STATUS_TABS: { name: string; matches: (status: Application['status'], hasInterview: boolean) => boolean }[] = [
  { name: 'All', matches: () => true },
  { name: 'Applied', matches: (s) => s === 'SUBMITTED' },
  { name: 'Under Review', matches: (s) => s === 'UNDER_REVIEW' },
  { name: 'Shortlisted', matches: (s) => s === 'SHORTLISTED' },
  { name: 'Interview', matches: (_s, hasInterview) => hasInterview },
  { name: 'Hired', matches: (s) => s === 'HIRED' },
  { name: 'Rejected', matches: (s) => s === 'REJECTED' },
  { name: 'Withdrawn', matches: (s) => s === 'WITHDRAWN' },
];

const SORTS = {
  recent: { label: 'Recently Applied', compare: (a: Application, b: Application) => time(b.appliedAt) - time(a.appliedAt) },
  oldest: { label: 'Oldest First', compare: (a: Application, b: Application) => time(a.appliedAt) - time(b.appliedAt) },
  updated: { label: 'Recently Updated', compare: (a: Application, b: Application) => time(b.updatedAt) - time(a.updatedAt) },
} as const;
type SortKey = keyof typeof SORTS;

const DATE_FILTERS = [
  { key: 'any', label: 'Any time', days: 0 },
  { key: '7', label: 'Last 7 days', days: 7 },
  { key: '30', label: 'Last 30 days', days: 30 },
  { key: '90', label: 'Last 3 months', days: 90 },
] as const;
type DateFilterKey = (typeof DATE_FILTERS)[number]['key'];

const STATUS_NOTE: Record<string, string> = {
  SUBMITTED: 'Your application has been sent to the hiring team.',
  UNDER_REVIEW: 'Your application is being reviewed by the hiring team.',
  SHORTLISTED: "You've been shortlisted. The recruiter may reach out to schedule an interview.",
  HIRED: "Congratulations! You've been hired for this role.",
  REJECTED: 'The company has decided to move forward with other candidates for this role.',
  WITHDRAWN: 'You withdrew this application. It is no longer being considered.',
};

const chipFor = (status: DisplayStatus) => STATUS_CHIP[status] ?? { label: humanize(status), color: '#64748b', bg: '#f1f5f9' };

function time(value?: string): number {
  return toDate(value)?.getTime() ?? 0;
}

interface TimelineStep {
  title: string;
  state: 'done' | 'current' | 'pending';
  meta: string;
  note?: string;
}

const MyApplications: React.FC = () => {
  const navigate = useNavigate();
  const { success, error: showError, warning, info } = useToast();
  const savedJobs = useSavedJobs();

  const [applications, setApplications] = useState<Application[]>([]);
  const [totalApplications, setTotalApplications] = useState(0);
  const [jobsById, setJobsById] = useState<Record<string, Job>>({});
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [resumesById, setResumesById] = useState<Record<string, Resume>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedTab, setSelectedTab] = useState('All');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [activeRightTab, setActiveRightTab] = useState('Overview');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [dateFilter, setDateFilter] = useState<DateFilterKey>('any');
  const [page, setPage] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [withdrawTarget, setWithdrawTarget] = useState<Application | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const filtersRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  // Only ever called with loading already shown (initial state, or by retry below).
  const load = useCallback(async () => {
    try {
      const appsPage = await applicationService.getMyApps(0, 100);
      const [jobs, interviewPage, resumes] = await Promise.all([
        jobService.getJobsByIds(appsPage.content.map((a) => a.jobId)),
        interviewService.getMyInterviews(0, 100).catch(() => ({ content: [] as Interview[] })),
        resumeService.getMyResumes().catch(() => [] as Resume[]),
      ]);
      setApplications(appsPage.content);
      setTotalApplications(appsPage.totalElements);
      setJobsById(jobs);
      setInterviews(interviewPage.content || []);
      setResumesById(Object.fromEntries(resumes.map((r) => [r.id, r])));
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Close the small menus on an outside click.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(e.target as Node)) setFiltersOpen(false);
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const interviewsByApp = useMemo(() => {
    const map: Record<string, Interview[]> = {};
    interviews
      .filter((i) => ACTIVE_INTERVIEW_STATUSES.has(i.status))
      .forEach((i) => { (map[i.applicationId] ||= []).push(i); });
    Object.values(map).forEach((list) => list.sort((a, b) => time(a.scheduledStart) - time(b.scheduledStart)));
    return map;
  }, [interviews]);

  const displayStatus = useCallback((app: Application): DisplayStatus => {
    const upcoming = (interviewsByApp[app.id] || []).some((i) => i.status !== 'COMPLETED' && time(i.scheduledEnd || i.scheduledStart) >= nowMs());
    return upcoming && !FINAL_STATUSES.has(app.status) ? 'INTERVIEW' : app.status;
  }, [interviewsByApp]);

  const tabCounts = useMemo(() => Object.fromEntries(
    STATUS_TABS.map((tab) => [tab.name, applications.filter((a) => tab.matches(a.status, !!interviewsByApp[a.id])).length]),
  ), [applications, interviewsByApp]);

  const filtered = useMemo(() => {
    const tab = STATUS_TABS.find((t) => t.name === selectedTab) ?? STATUS_TABS[0];
    const days = DATE_FILTERS.find((f) => f.key === dateFilter)?.days ?? 0;
    const since = days ? nowMs() - days * 86_400_000 : 0;
    const q = query.trim().toLowerCase();
    return applications
      .filter((a) => tab.matches(a.status, !!interviewsByApp[a.id]))
      .filter((a) => !since || time(a.appliedAt) >= since)
      .filter((a) => {
        if (!q) return true;
        const job = jobsById[a.jobId];
        return [job?.title, job?.companyName, job?.location].some((v) => v?.toLowerCase().includes(q));
      })
      .sort(SORTS[sort].compare);
  }, [applications, selectedTab, dateFilter, query, sort, jobsById, interviewsByApp]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE);
  const selectedApp = filtered.find((a) => a.id === selectedAppId) ?? visible[0] ?? null;
  const selectedJob = selectedApp ? jobsById[selectedApp.jobId] : undefined;


  const kpis = useMemo(() => {
    const now = new Date();
    const count = (status: string) => applications.filter((a) => a.status === status).length;
    const activeInterviews = interviews.filter((i) => i.status !== 'CANCELLED');
    return [
      { label: 'Total Applications', value: totalApplications, thisMonth: applications.filter((a) => isSameMonth(a.appliedAt, now)).length, icon: Briefcase, tone: 'primary' },
      { label: 'Under Review', value: count('UNDER_REVIEW'), thisMonth: applications.filter((a) => a.status === 'UNDER_REVIEW' && isSameMonth(a.updatedAt, now)).length, icon: Clock, tone: 'warning' },
      { label: 'Shortlisted', value: count('SHORTLISTED'), thisMonth: applications.filter((a) => a.status === 'SHORTLISTED' && isSameMonth(a.shortlistedAt || a.updatedAt, now)).length, icon: Users, tone: 'info' },
      { label: 'Interviews', value: activeInterviews.length, thisMonth: activeInterviews.filter((i) => isSameMonth(i.createdAt, now)).length, icon: Calendar, tone: 'primary' },
      { label: 'Offers', value: count('HIRED'), thisMonth: applications.filter((a) => a.status === 'HIRED' && isSameMonth(a.updatedAt, now)).length, icon: FileCheck, tone: 'success' },
    ];
  }, [applications, interviews, totalApplications]);

  const timelineFor = (app: Application): TimelineStep[] => {
    const appInterviews = interviewsByApp[app.id] || [];
    const reached = (status: string) => {
      const order = ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'HIRED'];
      return order.indexOf(app.status) >= order.indexOf(status);
    };
    const steps: TimelineStep[] = [
      { title: 'Application Submitted', state: 'done', meta: `${formatRelativeTime(app.appliedAt)} • ${formatDateTime(app.appliedAt)}` },
    ];
    const isFinalNegative = app.status === 'REJECTED' || app.status === 'WITHDRAWN';

    steps.push(app.status === 'UNDER_REVIEW'
      ? { title: 'Under Review', state: 'current', meta: `Since ${formatDate(app.updatedAt)}` }
      : reached('UNDER_REVIEW') || app.shortlistedAt
        ? { title: 'Under Review', state: 'done', meta: 'Completed' }
        : { title: 'Under Review', state: 'pending', meta: 'Pending' });

    if (app.shortlistedAt || reached('SHORTLISTED')) {
      steps.push({ title: 'Shortlisted', state: app.status === 'SHORTLISTED' && appInterviews.length === 0 ? 'current' : 'done', meta: app.shortlistedAt ? formatDateTime(app.shortlistedAt) : 'Completed' });
    } else if (!isFinalNegative) {
      steps.push({ title: 'Shortlisted', state: 'pending', meta: 'Pending' });
    }

    if (appInterviews.length > 0) {
      const next = appInterviews.find((i) => time(i.scheduledStart) >= nowMs()) ?? appInterviews[appInterviews.length - 1];
      const upcoming = time(next.scheduledStart) >= nowMs();
      steps.push({
        title: `Interview${appInterviews.length > 1 ? `s (${appInterviews.length})` : ''}`,
        state: upcoming && !FINAL_STATUSES.has(app.status) ? 'current' : 'done',
        meta: `${humanize(next.roundType)} round • ${formatDateTime(next.scheduledStart)}`,
      });
    } else if (!isFinalNegative && app.status !== 'HIRED') {
      steps.push({ title: 'Interview', state: 'pending', meta: 'Pending' });
    }

    if (app.status === 'HIRED') steps.push({ title: 'Hired', state: 'done', meta: formatDateTime(app.updatedAt) });
    else if (app.status === 'REJECTED') steps.push({ title: 'Not Selected', state: 'current', meta: formatDateTime(app.rejectedAt || app.updatedAt) });
    else if (app.status === 'WITHDRAWN') steps.push({ title: 'Withdrawn', state: 'current', meta: formatDateTime(app.withdrawnAt || app.updatedAt) });
    else steps.push({ title: 'Hired', state: 'pending', meta: 'Pending' });

    // The note explains the step the application is currently on (or the latest one it completed).
    const current = steps.find((s) => s.state === 'current') ?? [...steps].reverse().find((s) => s.state === 'done') ?? steps[0];
    current.note = STATUS_NOTE[app.status];
    return steps;
  };

  const historyFor = (app: Application) => {
    const entries: { title: string; at?: string; current?: boolean }[] = [
      { title: 'Application Submitted', at: app.appliedAt },
    ];
    if (app.shortlistedAt) entries.push({ title: 'Shortlisted', at: app.shortlistedAt });
    (interviewsByApp[app.id] || []).forEach((i) => entries.push({ title: `${humanize(i.roundType)} interview (${humanize(i.status).toLowerCase()})`, at: i.scheduledStart }));
    if (app.status === 'HIRED') entries.push({ title: 'Hired', at: app.updatedAt });
    if (app.rejectedAt) entries.push({ title: 'Not Selected', at: app.rejectedAt });
    if (app.withdrawnAt) entries.push({ title: 'Withdrawn', at: app.withdrawnAt });
    entries.sort((a, b) => time(a.at) - time(b.at));
    entries[entries.length - 1].current = true;
    return entries;
  };

  const confirmWithdraw = async () => {
    if (!withdrawTarget || withdrawing) return;
    setWithdrawing(true);
    try {
      const updated = await applicationService.withdraw(withdrawTarget.id);
      setApplications((prev) => prev.map((a) => (a.id === withdrawTarget.id ? { ...a, ...updated, id: a.id } : a)));
      success('Your application has been withdrawn.');
      setWithdrawTarget(null);
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setWithdrawing(false);
    }
  };

  const toggleSave = () => {
    if (!selectedJob) { warning('This job posting is no longer available to save.'); return; }
    if (savedJobs.toggle(selectedJob)) success('Saved to your jobs.');
    else info('Removed from your saved jobs.');
  };

  if (loading) {
    return (
      <div className="apps-page">
        <div className="skeleton" style={{ height: '3.5rem', borderRadius: 'var(--radius-lg)' }} />
        <div className="apps-kpi-grid">
          {[1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" style={{ height: '6rem', borderRadius: 'var(--radius-xl)' }} />)}
        </div>
        <div className="skeleton" style={{ height: '24rem', borderRadius: 'var(--radius-xl)' }} />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="apps-page">
        <div className="empty-state card p-12">
          <AlertCircle className="empty-state-icon" />
          <div className="empty-state-title">Couldn't load your applications</div>
          <div className="empty-state-text">{loadError}</div>
          <button type="button" onClick={() => { setLoading(true); setLoadError(null); load(); }} className="btn btn-outline"><RotateCcw size={15} /> Try Again</button>
        </div>
      </div>
    );
  }

  const selectedChip = selectedApp ? chipFor(displayStatus(selectedApp)) : null;
  const selectedResume = selectedApp ? resumesById[selectedApp.resumeId] : undefined;
  const selectedSalary = selectedJob ? formatSalaryRange(selectedJob.minSalary, selectedJob.maxSalary, selectedJob.currency) : '';
  const selectedSaved = selectedJob ? savedJobs.isSaved(selectedJob.jobId || selectedJob.id) : false;
  const canWithdraw = selectedApp ? !FINAL_STATUSES.has(selectedApp.status) : false;
  const activeDateFilter = DATE_FILTERS.find((f) => f.key === dateFilter)!;

  return (
    <div className="apps-page">

      {/* Header */}
      <div className="apps-toolbar">
        <div>
          <h1 className="text-2xl font-extrabold">My Applications</h1>
          <p className="text-muted text-sm">Track the status of your job applications</p>
        </div>
        <div className="flex gap-3 items-center">
          <div className="input-group" style={{ width: '17.5rem' }}>
            <span className="input-icon"><Search size={16} /></span>
            <input
              type="search"
              placeholder="Search applications..."
              className="form-input"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(0); }}
              aria-label="Search applications by job title, company or location"
            />
          </div>
          <div className="dropdown" ref={filtersRef}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={filtersOpen}
            >
              <SlidersHorizontal size={16} /> Filters{dateFilter !== 'any' ? ' (1)' : ''}
            </button>
            {filtersOpen && (
              <div className="dropdown-menu" role="menu">
                <div className="text-xs font-semibold text-muted" style={{ padding: '0.375rem 0.75rem' }}>Applied</div>
                {DATE_FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={dateFilter === f.key}
                    className="dropdown-item w-full"
                    onClick={() => { setDateFilter(f.key); setPage(0); setFiltersOpen(false); }}
                  >
                    <span style={{ width: 15, display: 'inline-flex' }}>{dateFilter === f.key && <Check size={15} />}</span>
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Status tabs */}
      <div className="apps-status-tabs">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.name}
            type="button"
            onClick={() => { setSelectedTab(tab.name); setPage(0); }}
            className={`apps-status-tab ${selectedTab === tab.name ? 'active' : ''}`}
            aria-pressed={selectedTab === tab.name}
          >
            {tab.name} {tabCounts[tab.name] > 0 && <span style={{ opacity: selectedTab === tab.name ? 1 : 0.7 }}>({tabCounts[tab.name]})</span>}
          </button>
        ))}
      </div>

      {/* KPI cards */}
      <div className="apps-kpi-grid">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="apps-kpi-card">
            <div className={`apps-kpi-icon tone-${kpi.tone}`}>
              <kpi.icon size={20} />
            </div>
            <div>
              <div className="apps-kpi-label">{kpi.label}</div>
              <div className="apps-kpi-value">{kpi.value}</div>
              <div className={`apps-kpi-trend ${kpi.thisMonth > 0 ? '' : 'text-light'}`}>
                {kpi.thisMonth > 0 ? `+${kpi.thisMonth} this month` : 'None this month'}
              </div>
            </div>
          </div>
        ))}
      </div>

      {applications.length === 0 ? (
        <div className="empty-state card p-12">
          <FileText className="empty-state-icon" />
          <div className="empty-state-title">You haven't applied for any jobs yet</div>
          <div className="empty-state-text">When you apply for a job, you can follow every step of the process here.</div>
          <Link to="/candidate/jobs" className="btn btn-primary">Browse Jobs</Link>
        </div>
      ) : (
        <div className="apps-layout">

          {/* Applications list */}
          <div>
            <div className="apps-list-header">
              <h3 className="font-bold">Applications</h3>
              <label className="text-xs text-muted flex items-center gap-2">
                Sort by:
                <select
                  className="apps-sort-select"
                  value={sort}
                  onChange={(e) => { setSort(e.target.value as SortKey); setPage(0); }}
                >
                  {(Object.keys(SORTS) as SortKey[]).map((key) => <option key={key} value={key}>{SORTS[key].label}</option>)}
                </select>
              </label>
            </div>

            {dateFilter !== 'any' && (
              <div className="flex items-center gap-2 text-xs text-muted mb-3">
                Applied: <span className="font-semibold text-secondary">{activeDateFilter.label}</span>
                <button type="button" className="dashboard-row-action" onClick={() => { setDateFilter('any'); setPage(0); }} aria-label="Clear date filter"><X size={12} /></button>
              </div>
            )}

            {visible.length > 0 ? (
              <div className="apps-list">
                {visible.map((app) => {
                  const job = jobsById[app.jobId];
                  const chip = chipFor(displayStatus(app));
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => { setSelectedAppId(app.id); setActiveRightTab('Overview'); }}
                      className={`apps-list-item ${selectedApp?.id === app.id ? 'selected' : ''}`}
                      aria-pressed={selectedApp?.id === app.id}
                    >
                      <div className="flex gap-4 items-center min-w-0">
                        <span className="apps-list-item-logo job-row-logo-box"><CompanyLogo name={job?.companyName} size={24} /></span>
                        <div className="min-w-0">
                          <h4 className="apps-list-item-title truncate">{job?.title || 'Job details unavailable'}</h4>
                          <div className="apps-list-item-company">{job?.companyName || '—'}</div>
                        </div>
                      </div>
                      <div className="flex gap-6 items-center">
                        <div style={{ minWidth: '6.25rem' }}>
                          {job?.location && <div className="apps-list-item-meta"><MapPin size={10} /> {job.location}</div>}
                          <div className="apps-list-item-applied">Applied {formatRelativeTime(app.appliedAt).toLowerCase()}</div>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="apps-status-chip" style={{ background: chip.bg, color: chip.color }}>{chip.label}</span>
                          <ChevronRight size={16} className="text-light" />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="card dashboard-panel-empty">
                <Search size={22} className="dashboard-panel-empty-icon" />
                <div className="dashboard-panel-empty-title">No applications match</div>
                <span>Try another status, search term, or date range.</span>
              </div>
            )}

            {/* Pagination */}
            <div className="flex justify-between items-center mt-6 pt-4 border-t border-light">
              <div className="text-xs text-muted">
                {filtered.length > 0
                  ? `Showing ${currentPage * PAGE_SIZE + 1} to ${currentPage * PAGE_SIZE + visible.length} of ${filtered.length} application${filtered.length === 1 ? '' : 's'}`
                  : 'No applications to show'}
                {totalApplications > applications.length && ` (your ${applications.length} most recent)`}
              </div>
              {pageCount > 1 && (
                <div className="pagination mt-0">
                  {Array.from({ length: pageCount }, (_, i) => i).slice(Math.max(0, currentPage - 2), Math.max(0, currentPage - 2) + 4).map((p) => (
                    <button key={p} type="button" onClick={() => setPage(p)} className={`pagination-btn ${p === currentPage ? 'active' : ''}`} aria-current={p === currentPage ? 'page' : undefined}>{p + 1}</button>
                  ))}
                  <button type="button" className="pagination-btn" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 0} aria-label="Previous page"><ChevronLeft size={14} /></button>
                  <button type="button" className="pagination-btn" onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount - 1} aria-label="Next page"><ChevronRight size={14} /></button>
                </div>
              )}
            </div>
          </div>

          {/* Detail panel */}
          {selectedApp && selectedChip ? (
            <div className="apps-detail-card">
              <div className="apps-detail-header">
                <div className="apps-detail-header-row">
                  <div className="flex gap-4 items-start min-w-0">
                    <span className="apps-detail-logo job-row-logo-box"><CompanyLogo name={selectedJob?.companyName} size={30} /></span>
                    <div className="min-w-0">
                      <h2 className="apps-detail-title">{selectedJob?.title || 'Job details unavailable'}</h2>
                      <div className="apps-detail-company">{selectedJob?.companyName || 'This posting may have been removed.'}</div>
                      {selectedJob && (
                        <div className="flex items-center text-xs text-muted flex-wrap" style={{ columnGap: '0.5rem', rowGap: '0.125rem' }}>
                          {[selectedJob.location, formatEmploymentType(selectedJob.employmentType), selectedSalary || 'Salary not disclosed']
                            .filter(Boolean)
                            .map((part, i) => <span key={part}>{i > 0 && '• '}{part}</span>)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="apps-status-chip" style={{ background: selectedChip.bg, color: selectedChip.color, fontSize: '0.75rem' }}>{selectedChip.label}</span>
                    <button
                      type="button"
                      className={`btn btn-sm btn-icon ${selectedSaved ? 'btn-primary' : 'btn-outline'}`}
                      onClick={toggleSave}
                      aria-label={selectedSaved ? 'Remove job from saved jobs' : 'Save this job'}
                      aria-pressed={selectedSaved}
                      title={selectedSaved ? 'Remove from saved jobs' : 'Save job'}
                    >
                      <Bookmark size={16} fill={selectedSaved ? 'currentColor' : 'none'} />
                    </button>
                    <div className="dropdown" ref={moreRef}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm btn-icon"
                        onClick={() => setMoreOpen((v) => !v)}
                        aria-label="More actions"
                        aria-haspopup="menu"
                        aria-expanded={moreOpen}
                      >
                        <MoreVertical size={20} />
                      </button>
                      {moreOpen && (
                        <div className="dropdown-menu" role="menu">
                          <Link to={`/candidate/applications/${selectedApp.id}`} className="dropdown-item" role="menuitem">
                            <FileText size={15} /> Open full details
                          </Link>
                          {selectedJob && (
                            <Link to={`/candidate/jobs/${selectedApp.jobId}`} className="dropdown-item" role="menuitem">
                              <ExternalLink size={15} /> View job posting
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="tabs" role="tablist">
                  {DETAIL_TABS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="tab"
                      aria-selected={activeRightTab === t}
                      onClick={() => setActiveRightTab(t)}
                      className={`tab ${activeRightTab === t ? 'active' : ''}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="apps-detail-body">
                {activeRightTab === 'Overview' && (
                  <div className="apps-overview-grid">
                    <div className="apps-overview-main">
                      <h4 className="font-bold text-sm mb-6">Application Timeline</h4>
                      <div className="apps-timeline">
                        <div className="apps-timeline-line" />
                        {timelineFor(selectedApp).map((step) => (
                          <div key={step.title} className={`apps-timeline-step ${step.state === 'pending' ? 'pending' : ''}`}>
                            <div className={`apps-timeline-dot apps-timeline-dot-${step.state}`}>
                              {step.state === 'done' && <Check size={14} />}
                            </div>
                            <div className="flex-1">
                              <div className="apps-timeline-title">{step.title}</div>
                              <div className="apps-timeline-meta">{step.meta}</div>
                              {step.note && <div className="apps-timeline-note">{step.note}</div>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="apps-overview-side">
                      <div className="apps-detail-sidebar-card">
                        <h4 className="font-bold text-sm">Application Details</h4>
                        <div className="kv-row"><span className="kv-row-label">Application ID</span><span className="kv-row-value font-mono" title={selectedApp.id}>{selectedApp.id.slice(0, 8).toUpperCase()}</span></div>
                        <div className="kv-row"><span className="kv-row-label">Applied On</span><span className="kv-row-value">{formatDate(selectedApp.appliedAt)}</span></div>
                        <div className="kv-row">
                          <span className="kv-row-label">Resume Used</span>
                          <div className="kv-row-value">
                            {selectedResume ? (selectedResume.title || selectedResume.originalFileName) : 'Not available'}
                            {selectedResume && <div className="kv-row-subvalue">(Version {selectedResume.version})</div>}
                          </div>
                        </div>
                        <div className="kv-row"><span className="kv-row-label">Cover Letter</span><span className="kv-row-value">{selectedApp.coverLetter ? 'Yes' : 'No'}</span></div>
                        <div className="kv-row"><span className="kv-row-label">Interviews</span><span className="kv-row-value">{(interviewsByApp[selectedApp.id] || []).length || 'None yet'}</span></div>
                        <div className="kv-row"><span className="kv-row-label">Last Updated</span><span className="kv-row-value">{formatDate(selectedApp.updatedAt)}</span></div>
                      </div>

                      <div className="flex gap-3 mt-auto">
                        <button
                          type="button"
                          className="btn btn-outline flex-1"
                          style={canWithdraw ? { borderColor: 'var(--danger-500)', color: 'var(--danger-500)' } : undefined}
                          disabled={!canWithdraw}
                          title={canWithdraw ? 'Withdraw this application' : `This application is ${formatApplicationStatus(selectedApp.status).toLowerCase()}`}
                          onClick={() => setWithdrawTarget(selectedApp)}
                        >
                          Withdraw
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/candidate/jobs/${selectedApp.jobId}`)}
                          className="btn btn-primary flex-1"
                          disabled={!selectedJob}
                        >
                          View Job <ChevronRight size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {activeRightTab === 'Timeline' && (
                  <div className="apps-overview-main">
                    <h4 className="font-bold text-sm mb-6">Full Status History</h4>
                    <div className="apps-timeline">
                      <div className="apps-timeline-line" />
                      {historyFor(selectedApp).map((entry, i) => (
                        <div key={`${entry.title}-${i}`} className="apps-timeline-step">
                          <div className={`apps-timeline-dot ${entry.current ? 'apps-timeline-dot-current' : 'apps-timeline-dot-done'}`}>
                            {!entry.current && <Check size={14} />}
                          </div>
                          <div>
                            <div className="apps-timeline-title">{entry.title}</div>
                            <div className="apps-timeline-meta">{formatDateTime(entry.at)}{entry.current ? ' — current stage' : ''}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeRightTab === 'Job Details' && (
                  <div className="apps-detail-sidebar-card" style={{ maxWidth: '28rem' }}>
                    <h4 className="font-bold text-sm">Role Summary</h4>
                    {selectedJob ? (
                      <>
                        <div className="kv-row"><span className="kv-row-label">Company</span><span className="kv-row-value">{selectedJob.companyName}</span></div>
                        <div className="kv-row"><span className="kv-row-label">Location</span><span className="kv-row-value">{selectedJob.location || 'Not specified'}</span></div>
                        <div className="kv-row"><span className="kv-row-label">Employment Type</span><span className="kv-row-value">{formatEmploymentType(selectedJob.employmentType) || 'Not specified'}</span></div>
                        <div className="kv-row"><span className="kv-row-label">Salary Range</span><span className="kv-row-value">{selectedSalary || 'Not disclosed'}</span></div>
                      </>
                    ) : (
                      <p className="text-xs text-muted">The job posting for this application is no longer available.</p>
                    )}
                  </div>
                )}

                {activeRightTab === 'Documents' && (
                  <div className="apps-detail-sidebar-card" style={{ maxWidth: '28rem' }}>
                    <h4 className="font-bold text-sm">Submitted Documents</h4>
                    <div className="kv-row">
                      <span className="kv-row-label">Resume</span>
                      <span className="kv-row-value">{selectedResume ? selectedResume.originalFileName || selectedResume.title : 'Not available'}</span>
                    </div>
                    <div className="kv-row"><span className="kv-row-label">Cover Letter</span><span className="kv-row-value">{selectedApp.coverLetter ? 'Included' : 'Not included'}</span></div>
                    {selectedApp.coverLetter && (
                      <p className="text-xs text-secondary whitespace-pre-line" style={{ lineHeight: 1.6 }}>{selectedApp.coverLetter}</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="apps-detail-card">
              <div className="dashboard-panel-empty" style={{ padding: '4rem 1.5rem' }}>
                <FileText size={26} className="dashboard-panel-empty-icon" />
                <div className="dashboard-panel-empty-title">Select an application</div>
                <span>Choose an application from the list to see its details.</span>
              </div>
            </div>
          )}

        </div>
      )}

      <ConfirmDialog
        open={!!withdrawTarget}
        title="Withdraw this application?"
        message={`${withdrawTarget && jobsById[withdrawTarget.jobId] ? `Your application for ${jobsById[withdrawTarget.jobId].title} will be withdrawn. ` : ''}The employer will no longer consider it, and this can't be undone.`}
        confirmLabel={withdrawing ? 'Withdrawing…' : 'Withdraw'}
        tone="danger"
        onConfirm={confirmWithdraw}
        onCancel={() => { if (!withdrawing) setWithdrawTarget(null); }}
      />
    </div>
  );
};

export default MyApplications;
