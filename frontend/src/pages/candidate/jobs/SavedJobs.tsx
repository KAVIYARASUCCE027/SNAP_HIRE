import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, List, Grid, Bookmark, X } from 'lucide-react';
import JobCard from '../../../components/jobs/JobCard';
import SavedJobsSidebar from '../../../components/jobs/SavedJobsSidebar';
import { applicationService } from '../../../api/applicationService';
import type { Job } from '../../../api/jobService';
import { useSavedJobs, type SavedJob } from '../../../store/savedJobsStore';
import { useToast } from '../../../contexts/ToastContext';
import { nowMs, toDate } from '../../../utils/format';

const RECENT_DAYS = 7;

const SORTS = {
  recent: { label: 'Recently Saved', compare: (a: SavedJob, b: SavedJob) => savedTime(b) - savedTime(a) },
  oldest: { label: 'Oldest Saved', compare: (a: SavedJob, b: SavedJob) => savedTime(a) - savedTime(b) },
  title: { label: 'Job Title (A–Z)', compare: (a: SavedJob, b: SavedJob) => (a.job.title || '').localeCompare(b.job.title || '') },
} as const;
type SortKey = keyof typeof SORTS;
type TabKey = 'all' | 'recent' | 'applied';

function savedTime(s: SavedJob): number {
  return toDate(s.savedAt)?.getTime() ?? 0;
}

const SavedJobs: React.FC = () => {
  const savedJobs = useSavedJobs();
  const { info } = useToast();
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [sort, setSort] = useState<SortKey>('recent');
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState<string | null>(null);
  const [appliedStatusByJob, setAppliedStatusByJob] = useState<Record<string, string>>({});

  // Which saved jobs the candidate has already applied to (for the Applied tab and the insights).
  useEffect(() => {
    let cancelled = false;
    applicationService.getMyApps(0, 100)
      .then((page) => {
        if (cancelled) return;
        setAppliedStatusByJob(Object.fromEntries(page.content.map((a) => [a.jobId, a.status])));
      })
      .catch(() => { /* the list still works without application statuses */ });
    return () => { cancelled = true; };
  }, []);

  const recentCutoff = nowMs() - RECENT_DAYS * 86_400_000;
  const counts = {
    all: savedJobs.saved.length,
    recent: savedJobs.saved.filter((s) => savedTime(s) >= recentCutoff).length,
    applied: savedJobs.saved.filter((s) => appliedStatusByJob[s.jobId]).length,
  };
  const tabs: { key: TabKey; label: string }[] = [
    { key: 'all', label: `All Saved (${counts.all})` },
    { key: 'recent', label: `Recently Added (${counts.recent})` },
    { key: 'applied', label: `Applied (${counts.applied})` },
  ];

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return savedJobs.saved
      .filter((s) => activeTab !== 'recent' || savedTime(s) >= recentCutoff)
      .filter((s) => activeTab !== 'applied' || !!appliedStatusByJob[s.jobId])
      .filter((s) => !location || (s.job.location?.trim() || 'Location not specified') === location)
      .filter((s) => !q || [s.job.title, s.job.companyName, s.job.location, ...(s.job.skills || [])]
        .some((v) => v?.toLowerCase().includes(q)))
      .sort(SORTS[sort].compare);
  }, [savedJobs.saved, activeTab, appliedStatusByJob, location, query, sort, recentCutoff]);

  const unsave = (jobId: string) => {
    savedJobs.remove(jobId);
    info('Removed from your saved jobs.');
  };

  const hasFilters = !!query.trim() || !!location || activeTab !== 'all';

  return (
    <div className="saved-jobs-page">

      <div className="saved-jobs-main">
        <div className="flex justify-between items-start mb-8 gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-extrabold">Saved Jobs</h1>
            <p className="text-muted text-sm">Jobs you've saved for later</p>
          </div>

          <div className="input-group" style={{ width: '18.75rem', maxWidth: '100%' }}>
            <span className="input-icon"><Search size={16} /></span>
            <input
              type="search"
              placeholder="Search saved jobs..."
              className="form-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search saved jobs"
            />
          </div>
        </div>

        <div className="saved-jobs-toolbar">
          <div className="tabs" style={{ boxShadow: 'none' }} role="tablist">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`tab ${activeTab === tab.key ? 'active' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-6" style={{ paddingBottom: '0.75rem' }}>
            <label className="flex items-center gap-2 text-xs text-muted">
              <span>Sort by:</span>
              <select className="saved-jobs-sort-btn" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                {(Object.keys(SORTS) as SortKey[]).map((key) => <option key={key} value={key}>{SORTS[key].label}</option>)}
              </select>
            </label>

            <div className="job-view-toggle">
              <button type="button" onClick={() => setViewMode('list')} className={viewMode === 'list' ? 'active' : ''} title="List view" aria-label="List view" aria-pressed={viewMode === 'list'}><List size={14} /></button>
              <button type="button" onClick={() => setViewMode('grid')} className={viewMode === 'grid' ? 'active' : ''} title="Grid view" aria-label="Grid view" aria-pressed={viewMode === 'grid'}><Grid size={14} /></button>
            </div>
          </div>
        </div>

        {location && (
          <div className="flex items-center gap-2 text-xs text-muted mb-4">
            Showing jobs in <span className="font-semibold text-secondary">{location}</span>
            <button type="button" className="dashboard-row-action" onClick={() => setLocation(null)} aria-label="Show all locations"><X size={12} /></button>
          </div>
        )}

        {visible.length > 0 ? (
          <div className={viewMode === 'grid' ? 'grid grid-cols-2 gap-4' : 'space-y-4'}>
            {visible.map((saved) => (
              <JobCard
                key={saved.jobId}
                job={saved.job as Job}
                isSaved
                onSave={() => unsave(saved.jobId)}
                className="hover:border-primary hover:shadow-md transition-all"
              />
            ))}
          </div>
        ) : savedJobs.saved.length === 0 ? (
          <div className="empty-state card p-12">
            <Bookmark className="empty-state-icon" />
            <div className="empty-state-title">No saved jobs yet</div>
            <div className="empty-state-text">Tap the bookmark on any job to save it here and come back to it later.</div>
            <Link to="/candidate/jobs" className="btn btn-primary">Browse Jobs</Link>
          </div>
        ) : (
          <div className="empty-state card p-12">
            <Search className="empty-state-icon" />
            <div className="empty-state-title">No saved jobs match</div>
            <div className="empty-state-text">Try a different search, tab, or location.</div>
            {hasFilters && (
              <button type="button" className="btn btn-outline" onClick={() => { setQuery(''); setLocation(null); setActiveTab('all'); }}>
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      <div className="saved-jobs-sidebar-col">
        <SavedJobsSidebar
          savedJobs={savedJobs.saved}
          appliedStatusByJob={appliedStatusByJob}
          activeLocation={location}
          onSelectLocation={setLocation}
          onShowApplied={() => { setActiveTab('applied'); setLocation(null); }}
        />
      </div>

    </div>
  );
};

export default SavedJobs;
