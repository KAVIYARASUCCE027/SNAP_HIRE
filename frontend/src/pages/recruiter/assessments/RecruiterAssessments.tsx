import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardList, Plus, Search, MoreVertical, Edit, Eye, Copy, Rocket, Archive, Clock, FileQuestion,
  ArrowUp, ArrowDown, MonitorPlay,
} from 'lucide-react';
import { assessmentService, parsePublishError } from '../../../api/assessmentService';
import type { AssessmentTemplateSummary, TemplateStatus, TemplateSortField } from '../../../api/assessmentService';
import { useToast } from '../../../contexts/ToastContext';
import { useConfirm } from '../../../hooks/useConfirm';
import { getErrorMessage } from '../../../api/client';
import { formatDate } from '../../../utils/format';

const STATUS_FILTERS: Array<TemplateStatus | 'ALL'> = ['ALL', 'DRAFT', 'PUBLISHED', 'ARCHIVED'];
const STATUS_BADGE: Record<TemplateStatus, string> = {
  DRAFT: 'badge-warning',
  PUBLISHED: 'badge-success',
  ARCHIVED: 'badge-secondary',
};
const SORT_OPTIONS: Array<{ value: TemplateSortField; label: string }> = [
  { value: 'updatedAt', label: 'Last updated' },
  { value: 'createdAt', label: 'Date created' },
  { value: 'title', label: 'Title' },
  { value: 'totalMarks', label: 'Total marks' },
];
const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 400;

/**
 * Every filter/sort/page here is a real assessment-service GET /mine query param — the backend
 * applies status/search/sort against the full dataset and returns accurate totals, replacing an
 * earlier version that fetched one 100-row page and filtered/searched client-side (a recruiter's
 * 101st template was simply unreachable; flagged and fixed in the Phase 3/4 closure pass).
 */
const RecruiterAssessments: React.FC = () => {
  const navigate = useNavigate();
  const { success, error } = useToast();
  const [askConfirm, confirmDialog] = useConfirm();

  const [templates, setTemplates] = useState<AssessmentTemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);

  const [statusFilter, setStatusFilter] = useState<TemplateStatus | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<TemplateSortField>('updatedAt');
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc');

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Debounce free-text search so every keystroke doesn't fire a request; the page resets to 0 in
  // the same state update as the debounced value so the two changes cause exactly one re-fetch
  // (see handleStatusFilterChange/handleSortChange below for why that pairing matters).
  useEffect(() => {
    const handle = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    fetchTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, statusFilter, debouncedQuery, sort, direction]);

  const fetchTemplates = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await assessmentService.listMine({
        page,
        size: PAGE_SIZE,
        search: debouncedQuery || undefined,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        sort,
        direction,
      });
      setTemplates(res.content || []);
      setTotalPages(res.totalPages || 1);
      setTotalElements(res.totalElements ?? 0);
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  // Status/sort changes reset to page 0 in the SAME handler that changes the filter, rather than
  // in a separate effect reacting to the filter — that keeps both state changes in one render, so
  // the fetch effect below fires exactly once with the final page+filter combination instead of
  // once for the old page with the new filter and again for the reset page.
  const handleStatusFilterChange = (s: TemplateStatus | 'ALL') => {
    setStatusFilter(s);
    setPage(0);
  };
  const handleSortChange = (s: TemplateSortField) => {
    setSort(s);
    setPage(0);
  };
  const toggleDirection = () => {
    setDirection(d => (d === 'asc' ? 'desc' : 'asc'));
    setPage(0);
  };

  const hasActiveFilters = statusFilter !== 'ALL' || debouncedQuery !== '';

  const handlePublish = async (t: AssessmentTemplateSummary) => {
    setOpenMenuId(null);
    const confirmed = await askConfirm({
      title: 'Publish this assessment?',
      message: `Publish "${t.title}"? Recruiters will be able to assign it to shortlisted candidates immediately.`,
      confirmLabel: 'Publish',
    });
    if (!confirmed) return;
    setBusyId(t.templateId);
    try {
      await assessmentService.publish(t.templateId);
      success('Assessment published.');
      fetchTemplates();
    } catch (err) {
      const validation = parsePublishError(err);
      if (validation) {
        error(validation.items.join(' '), 'Cannot publish — incomplete assessment');
      } else {
        error(getErrorMessage(err));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleArchive = async (t: AssessmentTemplateSummary) => {
    setOpenMenuId(null);
    const confirmed = await askConfirm({
      title: 'Archive this assessment?',
      message: `Archive "${t.title}"? It can no longer be assigned to candidates once archived.`,
      confirmLabel: 'Archive',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusyId(t.templateId);
    try {
      await assessmentService.archive(t.templateId);
      success('Assessment archived.');
      fetchTemplates();
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleClone = async (t: AssessmentTemplateSummary) => {
    setOpenMenuId(null);
    setBusyId(t.templateId);
    try {
      const clone = await assessmentService.clone(t.templateId);
      success('Cloned as a new draft.');
      navigate(`/recruiter/assessments/${clone.templateId}/edit`);
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="row-stack-sm justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Assessments</h1>
          <p className="text-muted">Build coding, MCQ, SQL, and descriptive assessments and assign them to shortlisted candidates.</p>
        </div>
        <button onClick={() => navigate('/recruiter/assessments/new')} className="btn btn-success">
          <Plus size={18} /> Create Assessment
        </button>
      </div>

      <div className="row-stack-sm gap-3 justify-between">
        <div className="tabs">
          {STATUS_FILTERS.map(s => (
            <button key={s} className={`tab ${statusFilter === s ? 'active' : ''}`} onClick={() => handleStatusFilterChange(s)}>
              {s === 'ALL' ? 'All' : s.charAt(0) + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
        <div className="flex gap-2 items-center">
          <div className="input-group" style={{ maxWidth: '18rem', width: '100%' }}>
            <span className="input-icon"><Search size={14} /></span>
            <input className="form-input" placeholder="Search by title…" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
          <select
            className="form-select"
            style={{ maxWidth: '10.5rem' }}
            value={sort}
            onChange={e => handleSortChange(e.target.value as TemplateSortField)}
            aria-label="Sort by"
          >
            {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button
            className="btn btn-ghost btn-sm btn-icon"
            onClick={toggleDirection}
            title={direction === 'asc' ? 'Ascending — click for descending' : 'Descending — click for ascending'}
          >
            {direction === 'asc' ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
          </button>
        </div>
      </div>

      <div className="card p-0 overflow-visible">
        {loading ? (
          <div className="p-6 space-y-4">
            {[1, 2, 3].map(i => <div key={i} className="skeleton h-24 rounded-xl"></div>)}
          </div>
        ) : loadError ? (
          <div className="empty-state p-12">
            <ClipboardList className="empty-state-icon" />
            <div className="empty-state-title">Couldn't load your assessments</div>
            <div className="empty-state-text">{loadError}</div>
            <button onClick={fetchTemplates} className="btn btn-outline mt-2">Try Again</button>
          </div>
        ) : templates.length > 0 ? (
          <div>
            <div className="overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Assessment</th>
                    <th>Status</th>
                    <th>Sections / Questions</th>
                    <th>Total Marks</th>
                    <th>Duration</th>
                    <th>Updated</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {templates.map(t => (
                    <tr key={t.templateId} className="hover:bg-muted transition-colors">
                      <td>
                        <button
                          className="font-bold text-primary-900 hover:text-primary mb-1 block text-left"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                          onClick={() => navigate(`/recruiter/assessments/${t.templateId}/edit`)}
                        >
                          {t.title}
                        </button>
                        {t.jobId && <div className="text-xs text-muted">Linked to a job posting</div>}
                      </td>
                      <td><span className={`badge ${STATUS_BADGE[t.status]}`}>{t.status}</span></td>
                      <td className="text-sm text-secondary">
                        <span className="inline-flex items-center gap-1"><FileQuestion size={13} /> {t.totalQuestionCount} question{t.totalQuestionCount === 1 ? '' : 's'}</span>
                      </td>
                      <td className="text-sm font-semibold">{t.totalMarks}</td>
                      <td className="text-sm text-secondary">
                        {t.durationMinutes ? <span className="inline-flex items-center gap-1"><Clock size={13} /> {t.durationMinutes} min</span> : '—'}
                      </td>
                      <td className="text-secondary text-sm">{formatDate(t.updatedAt)}</td>
                      <td className="text-right relative">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                          {(t.status === 'PUBLISHED' || t.hasAssignments) && (
                            <button
                              onClick={() => navigate(`/recruiter/assessments/${t.templateId}/monitor`)}
                              className="btn btn-outline btn-sm"
                              title="Assign candidates and watch proctored attempts live"
                            >
                              <MonitorPlay size={13} /> Monitor
                            </button>
                          )}
                          {t.status === 'DRAFT' && (
                            <button
                              onClick={() => handlePublish(t)}
                              disabled={busyId === t.templateId}
                              className="btn btn-primary btn-sm"
                            >
                              <Rocket size={13} /> Publish
                            </button>
                          )}
                          <button
                            className="btn btn-ghost btn-sm btn-icon"
                            aria-label="Row actions"
                            onClick={() => setOpenMenuId(openMenuId === t.templateId ? null : t.templateId)}
                          >
                            <MoreVertical size={16} />
                          </button>
                          {openMenuId === t.templateId && (
                            <>
                              <div className="fixed inset-0 z-40" onClick={() => setOpenMenuId(null)}></div>
                              <div className="absolute right-6 top-10 bg-white border border-light shadow-lg rounded-xl py-1 z-50 w-44 text-left">
                                <button className="dropdown-item" onClick={() => { setOpenMenuId(null); navigate(`/recruiter/assessments/${t.templateId}/edit`); }}>
                                  <Edit size={14} /> {t.hasAssignments ? 'View (locked)' : 'Edit'}
                                </button>
                                <button className="dropdown-item" onClick={() => { setOpenMenuId(null); navigate(`/recruiter/assessments/${t.templateId}/preview`); }}>
                                  <Eye size={14} /> Preview
                                </button>
                                <button className="dropdown-item" onClick={() => handleClone(t)}>
                                  <Copy size={14} /> Clone as Draft
                                </button>
                                {t.status !== 'ARCHIVED' && (
                                  <>
                                    <div className="dropdown-divider"></div>
                                    <button className="dropdown-item dropdown-item-danger" onClick={() => handleArchive(t)}>
                                      <Archive size={14} /> Archive
                                    </button>
                                  </>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="p-4 border-t border-light flex justify-center">
                <div className="pagination mt-0">
                  <button className="pagination-btn" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Prev</button>
                  <span className="px-4 text-sm font-medium text-secondary-500 flex items-center">
                    Page {page + 1} of {totalPages} · {totalElements} total
                  </span>
                  <button className="pagination-btn" disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)}>Next</button>
                </div>
              </div>
            )}
          </div>
        ) : hasActiveFilters ? (
          <div className="empty-state p-12">
            <Search className="empty-state-icon" />
            <div className="empty-state-title">No assessments match your filters</div>
            <div className="empty-state-text">Try a different status or search term.</div>
          </div>
        ) : (
          <div className="empty-state p-12">
            <ClipboardList className="empty-state-icon" />
            <div className="empty-state-title">No assessments yet</div>
            <div className="empty-state-text">Create your first assessment to start screening shortlisted candidates with coding, MCQ, SQL, or descriptive questions.</div>
            <button onClick={() => navigate('/recruiter/assessments/new')} className="btn btn-success mt-2">Create Assessment</button>
          </div>
        )}
      </div>
      {confirmDialog}
    </div>
  );
};

export default RecruiterAssessments;
