import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, List, Grid, SlidersHorizontal, Wifi, WifiOff, Bell, X, ChevronDown } from 'lucide-react';
import JobCard from '../../components/jobs/JobCard';
import JobFilters from '../../components/jobs/JobFilters';
import { jobService } from '../../api/jobService';
import type { Job } from '../../api/jobService';
import { useToast } from '../../contexts/ToastContext';
import { getErrorMessage } from '../../api/client';
import useAuthStore from '../../store/authStore';
import { useSavedJobs } from '../../store/savedJobsStore';
import useJobSocket from '../../hooks/useJobSocket';

/** Sort orders job-service's search accepts (it whitelists createdAt/publishedAt/applicationDeadline/title). */
const SORT_OPTIONS = {
  recent: { label: 'Most Recent', sortBy: 'createdAt', sortDir: 'DESC' },
  title: { label: 'Job Title (A–Z)', sortBy: 'title', sortDir: 'ASC' },
} as const;
type SortKey = keyof typeof SORT_OPTIONS;

const JobMarketplace: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated, user } = useAuthStore();
  const { warning, success } = useToast();
  const savedJobs = useSavedJobs();

  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [totalElements, setTotalElements] = useState(0);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<SortKey>('recent');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [showFilters, setShowFilters] = useState(true);
  const [filters, setFilters] = useState<any>({
    keyword: searchParams.get('keyword') || '',
    location: searchParams.get('location') || '',
  });

  // ── Real-time: newly arrived jobs queue ───────────────────────────────────
  const [newJobsBanner, setNewJobsBanner] = useState<Job[]>([]);
  const [showNewJobsBar, setShowNewJobsBar] = useState(false);
  const bannerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleNewJob = useCallback((job: Job) => {
    setNewJobsBanner(prev => {
      if (prev.some(j => j.id === job.id || j.jobId === job.jobId)) return prev;
      return [job, ...prev];
    });
    setShowNewJobsBar(true);
    if (bannerTimeoutRef.current) clearTimeout(bannerTimeoutRef.current);
    bannerTimeoutRef.current = setTimeout(() => setShowNewJobsBar(false), 12000);
  }, []);

  const { isConnected } = useJobSocket({
    onNewJob: handleNewJob,
    enabled: isAuthenticated && user?.role === 'CANDIDATE',
  });

  const applyNewJobs = () => {
    setJobs(prev => {
      const existingIds = new Set(prev.map(j => j.id));
      const fresh = newJobsBanner.filter(j => !existingIds.has(j.id));
      return [...fresh, ...prev];
    });
    setTotalElements(prev => prev + newJobsBanner.length);
    setNewJobsBanner([]);
    setShowNewJobsBar(false);
  };

  const dismissBanner = () => setShowNewJobsBar(false);

  useEffect(() => {
    return () => { if (bannerTimeoutRef.current) clearTimeout(bannerTimeoutRef.current); };
  }, []);
  // ─────────────────────────────────────────────────────────────────────────

  const fetchJobs = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const activeFilters = Object.fromEntries(
        Object.entries(filters).filter(([_, v]) => v != null && v !== '')
      );
      const { sortBy, sortDir } = SORT_OPTIONS[sort];
      const response = await jobService.search({ ...activeFilters, status: 'PUBLISHED', page, size: 10, sortBy, sortDir });
      // A real, successful response with zero matches is a legitimate "no results for these
      // filters" outcome — it must reach the empty state below, not be masked by fixture data.
      setJobs(response.content || []);
      setTotalElements(response.totalElements || 0);
    } catch (err) {
      // A genuine fetch failure must be visible as an error, not silently hidden behind
      // invented listings — a candidate acting on fake Google/Microsoft/Amazon jobs when the
      // real search is actually down is worse than an honest "couldn't load" message.
      setLoadError(getErrorMessage(err));
      setJobs([]);
      setTotalElements(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchJobs(); }, [page, filters, sort]);

  const handleFilterChange = (newFilters: any) => {
    setFilters(newFilters);
    setPage(0);
    const params = new URLSearchParams();
    Object.entries(newFilters).forEach(([key, value]) => { if (value) params.set(key, value as string); });
    setSearchParams(params, { replace: true });
  };

  const handleSaveJob = (jobId: string) => {
    if (!savedJobs.canSave) { warning('Log in as a candidate to save jobs.'); return; }
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return;
    if (savedJobs.toggle(job)) success('Saved to your jobs.');
  };

  return (
    <div className="job-marketplace-page">
      <div className="job-marketplace-blob" aria-hidden="true" />

      {showNewJobsBar && newJobsBanner.length > 0 && (
        <div className="job-new-banner">
          <div className="job-new-banner-inner">
            <div className="flex items-center gap-3">
              <span className="job-new-banner-dot" />
              <Bell size={16} />
              <span className="font-bold text-sm">
                {newJobsBanner.length === 1
                  ? `New job posted: "${newJobsBanner[0].title}" at ${newJobsBanner[0].companyName}`
                  : `${newJobsBanner.length} new jobs posted`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={applyNewJobs} className="job-new-banner-btn">Show now</button>
              <button onClick={dismissBanner} className="job-new-banner-dismiss" title="Dismiss"><X size={16} /></button>
            </div>
          </div>
        </div>
      )}

      <div className="job-marketplace-layout">
        {showFilters && (
          <div className="job-filter-col">
            <div className="job-filter-sticky">
              <div className="card p-0" style={{ overflow: 'hidden' }}>
                <div className="job-filter-header">
                  <span className="font-bold text-sm">Filters</span>
                  <button onClick={() => handleFilterChange({})} className="text-xs font-semibold text-primary-600" style={{ background: 'none', border: 'none', cursor: 'pointer' }}>Clear all</button>
                </div>
                <div className="p-5">
                  <JobFilters onFilterChange={handleFilterChange} />
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="job-listing-col">
          <div className="mb-6">
            <div className="job-breadcrumb">Find Jobs <span className="job-breadcrumb-sep">›</span> <span className="text-primary">Search Results</span></div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-extrabold mb-1">Find your dream job</h1>
              {isAuthenticated && user?.role === 'CANDIDATE' && (
                <span className={`job-live-badge ${isConnected ? 'job-live-badge-on' : 'job-live-badge-off'}`}>
                  {isConnected ? (<><span className="job-live-dot" /><Wifi size={11} /> LIVE</>) : (<><WifiOff size={11} /> Connecting…</>)}
                </span>
              )}
            </div>
            <p className="text-sm text-muted">Discover jobs that match your skills and career goals</p>
          </div>

          <div className="job-toolbar">
            <div className="flex items-center gap-3">
              <button onClick={() => setShowFilters(!showFilters)} className="job-filter-toggle-btn">
                <SlidersHorizontal size={14} /> {showFilters ? 'Hide' : 'Show'} Filters
              </button>
              <span className="text-sm font-semibold">
                {loading ? <span className="skeleton" style={{ display: 'inline-block', width: '5rem', height: '0.875rem' }} /> : <>{totalElements.toLocaleString()} <span className="text-muted font-medium">{totalElements === 1 ? 'job found' : 'jobs found'}</span></>}
              </span>
              {newJobsBanner.length > 0 && !showNewJobsBar && (
                <button onClick={() => setShowNewJobsBar(true)} className="job-new-chip">
                  <Bell size={11} /> {newJobsBanner.length} new <ChevronDown size={10} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 text-sm text-muted">
                <span>Sort by:</span>
                <select
                  className="job-sort-select"
                  value={sort}
                  onChange={(e) => { setSort(e.target.value as SortKey); setPage(0); }}
                  aria-label="Sort jobs"
                >
                  {(Object.keys(SORT_OPTIONS) as SortKey[]).map((key) => (
                    <option key={key} value={key}>{SORT_OPTIONS[key].label}</option>
                  ))}
                </select>
              </div>
              <div className="job-view-toggle">
                <button onClick={() => setViewMode('list')} className={viewMode === 'list' ? 'active' : ''} title="List view"><List size={14} /></button>
                <button onClick={() => setViewMode('grid')} className={viewMode === 'grid' ? 'active' : ''} title="Grid view"><Grid size={14} /></button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" style={{ borderRadius: 'var(--radius-xl)', height: '8rem' }} />)}
            </div>
          ) : loadError ? (
            <div className="empty-state card p-12">
              <AlertCircle className="empty-state-icon" />
              <div className="empty-state-title">Couldn't load jobs</div>
              <div className="empty-state-text">{loadError}</div>
              <button onClick={fetchJobs} className="btn btn-outline mt-2">Try Again</button>
            </div>
          ) : jobs.length > 0 ? (
            <>
              <div className={viewMode === 'grid' ? 'grid grid-cols-2 gap-3' : 'flex flex-col gap-3'}>
                {jobs.map((job, idx) => (
                  <div key={job.id} className={idx < newJobsBanner.length ? 'animate-slide-down' : undefined}>
                    <JobCard job={job} isSaved={savedJobs.isSaved(job.id)} onSave={handleSaveJob} />
                  </div>
                ))}
              </div>

              {totalElements > 10 && (
                <div className="pagination" style={{ justifyContent: 'center', marginTop: '1.75rem' }}>
                  <button disabled={page === 0} onClick={() => setPage(page - 1)} className="pagination-btn">← Previous</button>
                  {[page - 1, page, page + 1].filter(p => p >= 0 && p < Math.ceil(totalElements / 10)).map(p => (
                    <button key={p} onClick={() => setPage(p)} className={`pagination-btn ${p === page ? 'active' : ''}`}>{p + 1}</button>
                  ))}
                  <button disabled={jobs.length < 10} onClick={() => setPage(page + 1)} className="pagination-btn">Next →</button>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state card p-12">
              <AlertCircle className="empty-state-icon" />
              <div className="empty-state-title">No jobs found</div>
              <div className="empty-state-text">We couldn't find jobs matching your filters. Try broadening your search.</div>
              <button onClick={() => handleFilterChange({})} className="btn btn-primary mt-2">Clear Filters</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default JobMarketplace;
