import React, { useState, useEffect, useCallback } from 'react';
import { Users, Filter, Briefcase, Mail, Phone, MapPin, Clock, FileText, ArrowUpDown, ClipboardList } from 'lucide-react';
import { useParams, useNavigate } from 'react-router-dom';
import { applicationService } from '../../../api/applicationService';
import type { Application } from '../../../api/applicationService';
import { jobService } from '../../../api/jobService';
import { resumeService } from '../../../api/resumeService';
import { getErrorMessage } from '../../../api/client';
import { useToast } from '../../../contexts/ToastContext';
import AtsScoreBadge from '../../../components/applications/AtsScoreBadge';
import AssignAssessmentModal from '../../../components/assessments/AssignAssessmentModal';
import type { AssignableApplication } from '../../../components/assessments/AssignAssessmentModal';
import { proctoringMonitorService } from '../../../api/proctoringMonitorService';
import type { ApplicationAssignmentSummary } from '../../../api/proctoringMonitorService';
import { humanize } from '../../../utils/format';

type SortOption = 'createdAt' | 'atsScore';

const PAGE_SIZE = 10;

const STATUS_FILTERS = ['ALL', 'SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'HIRED', 'REJECTED', 'WITHDRAWN'] as const;

const STATUS_STYLES: Record<string, string> = {
  SUBMITTED: 'bg-secondary-100 text-secondary-700',
  UNDER_REVIEW: 'bg-warning-100 text-warning-700',
  SHORTLISTED: 'bg-info-100 text-info-600',
  HIRED: 'bg-success-100 text-success-700',
  REJECTED: 'bg-danger-100 text-danger-700',
  WITHDRAWN: 'bg-secondary-100 text-secondary-500',
};

/**
 * Transitions the backend actually accepts. Offering anything else just earns a 409,
 * so terminal states (HIRED / REJECTED / WITHDRAWN) get no actions at all.
 */
const NEXT_ACTIONS: Record<string, { label: string; status: string; variant: string }[]> = {
  SUBMITTED: [
    { label: 'Review', status: 'UNDER_REVIEW', variant: 'btn-primary' },
    { label: 'Reject', status: 'REJECTED', variant: 'btn-outline' },
  ],
  UNDER_REVIEW: [
    { label: 'Shortlist', status: 'SHORTLISTED', variant: 'btn-primary' },
    { label: 'Reject', status: 'REJECTED', variant: 'btn-outline' },
  ],
  SHORTLISTED: [
    { label: 'Hire', status: 'HIRED', variant: 'btn-primary' },
    { label: 'Reject', status: 'REJECTED', variant: 'btn-outline' },
  ],
};

const STATUS_ACTIONS: Record<string, (id: string) => Promise<unknown>> = {
  UNDER_REVIEW: applicationService.review,
  SHORTLISTED: applicationService.shortlist,
  REJECTED: applicationService.reject,
  HIRED: applicationService.hire,
};

/** Human label for the "Test Assigned" chip, keyed by the assessment's own AssignmentStatus —
 * kept separate from Application.status since assigning a test never mutates the application's
 * own workflow state. */
const ASSIGNMENT_STATUS_LABELS: Record<string, string> = {
  ASSIGNED: 'Test assigned',
  AVAILABLE: 'Test assigned',
  VERIFICATION_PENDING: 'Verifying identity',
  IN_PROGRESS: 'Test in progress',
  SUBMITTED: 'Test submitted',
  AUTO_SUBMITTED: 'Test auto-submitted',
  EXPIRED: 'Test expired',
  EVALUATED: 'Test evaluated',
  CANCELLED: 'Test cancelled',
  TERMINATED: 'Test terminated',
};

const formatDate = (value?: string) => {
  if (!value) return 'Unknown date';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Unknown date'
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

const RecruiterApplications: React.FC = () => {
  const { jobId } = useParams<{ jobId?: string }>();
  const navigate = useNavigate();
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('createdAt');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  /** True while falling back to per-job fan-out, where filtering and sorting happen client-side. */
  const [clientSideFilter, setClientSideFilter] = useState(false);
  /** Shortlisted applicants picked for an assessment — kept across pages/filters until assigned or cleared. */
  const [selected, setSelected] = useState<Map<string, Application>>(new Map());
  const [assignTargets, setAssignTargets] = useState<AssignableApplication[] | null>(null);
  /** "Test Assigned" indicator, keyed by applicationId — populated after each page of applicants loads. */
  const [assignments, setAssignments] = useState<Map<string, ApplicationAssignmentSummary>>(new Map());

  const { error, success } = useToast();

  /** Legacy path: walk the recruiter's jobs and merge their applicants. */
  const fetchByFanOut = useCallback(async () => {
    const jobs = await jobService.getMyJobs(0, 50);
    const pages = await Promise.all(
      (jobs.content || []).map((job) =>
        applicationService
          .getByJob(job.id, 0, 50)
          .then((res) => (res.content || []).map((app) => ({ ...app, jobTitle: app.jobTitle || job.title })))
          .catch(() => [] as Application[])
      )
    );
    return pages.flat();
  }, []);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    const status = statusFilter === 'ALL' ? undefined : statusFilter;

    try {
      if (jobId) {
        const res = await applicationService.getByJob(jobId, page, PAGE_SIZE, status, sortBy, 'DESC');
        setApplications(res.content);
        setTotalPages(res.totalPages || 1);
        setTotalElements(res.totalElements);
        setClientSideFilter(false);
        return;
      }

      const res = await applicationService.getMyApplicants(page, PAGE_SIZE, status, sortBy, 'DESC');
      setApplications(res.content);
      setTotalPages(res.totalPages || 1);
      setTotalElements(res.totalElements);
      setClientSideFilter(false);
    } catch (err) {
      if (jobId) {
        console.error(err);
        error(getErrorMessage(err));
        setApplications([]);
        setTotalPages(1);
        setTotalElements(0);
        return;
      }

      // The aggregated endpoint may not be available yet — merge per job instead.
      console.warn('Falling back to per-job applicant lookup', err);
      try {
        const merged = await fetchByFanOut();
        if (sortBy === 'atsScore') {
          merged.sort((a, b) => (b.atsScore ?? -1) - (a.atsScore ?? -1));
        }
        setApplications(merged);
        setTotalPages(1);
        setTotalElements(merged.length);
        setClientSideFilter(true);
      } catch (fallbackErr) {
        console.error(fallbackErr);
        error(getErrorMessage(fallbackErr));
        setApplications([]);
        setTotalPages(1);
        setTotalElements(0);
      }
    } finally {
      setLoading(false);
    }
  }, [jobId, page, statusFilter, sortBy, error, fetchByFanOut]);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  const refreshAssignments = useCallback(async (appIds: string[]) => {
    if (appIds.length === 0) {
      setAssignments(new Map());
      return;
    }
    try {
      const summaries = await proctoringMonitorService.assignmentsByApplication(appIds);
      setAssignments(new Map(summaries.map(s => [s.applicationId, s])));
    } catch (err) {
      // Non-critical: the applicant list still works without the "Test Assigned" chip.
      console.warn('Failed to load assignment summaries', err);
    }
  }, []);

  useEffect(() => {
    refreshAssignments(applications.map(a => a.id));
  }, [applications, refreshAssignments]);

  const handleStatusUpdate = async (appId: string, newStatus: string) => {
    const action = STATUS_ACTIONS[newStatus];
    if (!action || !appId) {
      error("This status change isn't available for this application.");
      return;
    }

    setUpdatingId(appId);
    try {
      await action(appId);
      success(`Applicant moved to ${humanize(newStatus).toLowerCase()}.`);
      // Re-read so the row reflects the state the backend actually settled on.
      await fetchApplications();
    } catch (err) {
      console.error(err);
      error(getErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleViewResume = async (app: Application) => {
    if (!app.resumeId) {
      error('This applicant did not attach a resume.');
      return;
    }
    try {
      const blob = await resumeService.download(app.resumeId);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      // Give the new tab time to claim the blob before releasing it.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      console.error(err);
      error(getErrorMessage(err));
    }
  };

  const toggleSelected = (app: Application) => {
    setSelected(prev => {
      const next = new Map(prev);
      if (next.has(app.id)) next.delete(app.id); else next.set(app.id, app);
      return next;
    });
  };

  const changeFilter = (filter: string) => {
    setStatusFilter(filter);
    setPage(0);
  };

  const visibleApps =
    clientSideFilter && statusFilter !== 'ALL'
      ? applications.filter((app) => app.status === statusFilter)
      : applications;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="ra-header-row">
        <div>
          <h1 className="text-2xl font-bold">Applicant Tracking</h1>
          <p className="text-muted">
            {jobId ? 'Candidates who applied to this job posting.' : 'Candidates across all your job postings.'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {!loading && (
            <span className="text-sm font-semibold text-secondary-500">
              {totalElements} {totalElements === 1 ? 'applicant' : 'applicants'}
            </span>
          )}
          <button
            className="btn btn-outline btn-sm"
            onClick={() => { setSortBy(sortBy === 'atsScore' ? 'createdAt' : 'atsScore'); setPage(0); }}
            title="Toggle sort order"
          >
            <ArrowUpDown size={14} className="mr-1" />
            {sortBy === 'atsScore' ? 'Sorted by ATS Score' : 'Sorted by Date'}
          </button>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="ra-selection-bar">
          <span className="font-semibold text-sm">
            {selected.size} shortlisted candidate{selected.size === 1 ? '' : 's'} selected
          </span>
          <div className="flex gap-2">
            <button className="btn btn-outline btn-sm" onClick={() => setSelected(new Map())}>Clear</button>
            <button className="btn btn-secondary btn-sm" onClick={() => setAssignTargets([...selected.values()])}>
              <ClipboardList size={14} className="mr-1" /> Assign assessment
            </button>
          </div>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        {/* Filters */}
        <div className="border-b border-light p-4 bg-muted flex flex-wrap gap-2 items-center">
          <Filter size={16} className="text-secondary-500 mr-2" />
          {STATUS_FILTERS.map(f => (
            <button
              key={f}
              onClick={() => changeFilter(f)}
              className={`status-filter-pill ${statusFilter === f ? 'active' : ''}`}
            >
              {f === 'ALL' ? 'All Applicants' : humanize(f)}
            </button>
          ))}
        </div>

        {/* Content */}
        {loading ? (
          <div className="p-6 space-y-4">
            {[1,2,3].map(i => <div key={i} className="skeleton h-24 rounded-xl"></div>)}
          </div>
        ) : visibleApps.length > 0 ? (
          <div>
            <div className="divide-y divide-light">
              {visibleApps.map(app => {
                const name = app.candidateName?.trim() || 'Candidate';
                const actions = NEXT_ACTIONS[app.status] || [];
                const assignment = assignments.get(app.id);
                return (
                  <div key={app.id} className="ra-app-row">
                    <div className="flex gap-3">
                    <input
                      type="checkbox"
                      className="ra-select"
                      checked={selected.has(app.id)}
                      disabled={app.status !== 'SHORTLISTED'}
                      onChange={() => toggleSelected(app)}
                      title={app.status === 'SHORTLISTED' ? 'Select for an assessment' : 'Only shortlisted candidates can be assigned an assessment'}
                      aria-label={`Select ${name} for an assessment`}
                    />
                    <div className="flex gap-4 cursor-pointer" onClick={() => navigate(`/recruiter/applications/${app.id}`)}>
                      {app.candidateProfileImageUrl ? (
                        <img
                          src={app.candidateProfileImageUrl}
                          alt={name}
                          className="w-12 h-12 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center font-bold text-primary-700 shrink-0">
                          {name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <h3 className="font-bold text-primary-900 hover:underline">{name}</h3>
                          <span className={`app-status-badge tracking-wide ${STATUS_STYLES[app.status] || 'bg-secondary-100 text-secondary-700'}`}>
                            {humanize(app.status)}
                          </span>
                          <AtsScoreBadge status={app.atsStatus} score={app.atsScore} category={app.atsCategory} />
                          {assignment && (
                            <span
                              className="app-status-badge tracking-wide bg-info-100 text-info-600"
                              title={assignment.templateTitle ? `Template: ${assignment.templateTitle}` : undefined}
                            >
                              <ClipboardList size={11} className="inline mr-1 -mt-0.5" />
                              {ASSIGNMENT_STATUS_LABELS[assignment.status] || 'Test assigned'}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted font-medium mb-2">
                          <span className="flex items-center gap-1 text-primary-700">
                            <Briefcase size={12}/> Applied for: {app.jobTitle || 'this role'}
                          </span>
                          <span className="flex items-center gap-1"><Clock size={12}/> {formatDate(app.appliedAt)}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                          {app.candidateEmail && (
                            <a href={`mailto:${app.candidateEmail}`} className="flex items-center gap-1 hover:text-primary">
                              <Mail size={12}/> {app.candidateEmail}
                            </a>
                          )}
                          {app.candidatePhone && (
                            <span className="flex items-center gap-1"><Phone size={12}/> {app.candidatePhone}</span>
                          )}
                          {app.candidateLocation && (
                            <span className="flex items-center gap-1"><MapPin size={12}/> {app.candidateLocation}</span>
                          )}
                          {!app.candidateEmail && !app.candidatePhone && (
                            <span className="italic">Contact details not shared yet</span>
                          )}
                        </div>
                      </div>
                    </div>
                    </div>

                    <div className="ra-app-actions">
                      <button
                        className="btn btn-ghost btn-sm border border-light"
                        onClick={() => handleViewResume(app)}
                        disabled={!app.resumeId}
                        title={app.resumeId ? 'Open resume' : 'No resume attached'}
                      >
                        <FileText size={14} className="mr-1" /> Resume
                      </button>

                      {app.status === 'SHORTLISTED' && (
                        <button className="btn btn-outline btn-sm" onClick={() => setAssignTargets([app])}>
                          <ClipboardList size={14} className="mr-1" /> Assign test
                        </button>
                      )}

                      {actions.length > 0 ? (
                        actions.map(action => (
                          <button
                            key={action.status}
                            className={`btn ${action.variant} btn-sm`}
                            disabled={updatingId === app.id}
                            onClick={() => handleStatusUpdate(app.id, action.status)}
                          >
                            {updatingId === app.id ? 'Saving…' : action.label}
                          </button>
                        ))
                      ) : (
                        <span className="text-xs text-muted italic px-2">No further action</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="p-4 border-t border-light flex justify-center">
                <div className="pagination mt-0">
                  <button className="pagination-btn" disabled={page === 0} onClick={() => setPage(page - 1)}>Prev</button>
                  <span className="px-4 text-sm font-medium text-secondary-500 flex items-center">Page {page + 1} of {totalPages}</span>
                  <button className="pagination-btn" disabled={page >= totalPages - 1} onClick={() => setPage(page + 1)}>Next</button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="empty-state p-12">
            <Users className="empty-state-icon" />
            <div className="empty-state-title">No applicants found</div>
            <div className="empty-state-text">No one has applied matching your current filters.</div>
            {statusFilter !== 'ALL' && (
              <button onClick={() => changeFilter('ALL')} className="btn btn-outline mt-2">Clear Filter</button>
            )}
          </div>
        )}
      </div>

      <AssignAssessmentModal
        open={assignTargets !== null}
        applications={assignTargets ?? []}
        onClose={() => setAssignTargets(null)}
        onAssigned={outcomes => {
          const assigned = new Set(outcomes.filter(o => o.success).map(o => o.applicationId));
          setSelected(prev => new Map([...prev].filter(([id]) => !assigned.has(id))));
          if (assigned.size > 0) {
            success(`Assessment assigned to ${assigned.size} candidate${assigned.size === 1 ? '' : 's'}.`);
            refreshAssignments(applications.map(a => a.id));
          }
        }}
      />
    </div>
  );
};

export default RecruiterApplications;
