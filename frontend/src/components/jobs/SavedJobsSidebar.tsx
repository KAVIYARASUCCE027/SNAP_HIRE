import React, { useMemo } from 'react';
import { Bookmark, Folder, Plus, ArrowRight, Lightbulb } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import type { SavedJob } from '../../store/savedJobsStore';
import { percentOf } from '../../utils/format';

interface SavedJobsSidebarProps {
  savedJobs: SavedJob[];
  /** Application status for each saved job the candidate has applied to, keyed by job id. */
  appliedStatusByJob: Record<string, string>;
  /** The location currently used to filter the list, if any. */
  activeLocation?: string | null;
  onSelectLocation?: (location: string | null) => void;
  onShowApplied?: () => void;
}

const GROUP_COLORS = ['#8b5cf6', '#10b981', '#f59e0b', '#3b82f6'];
const CIRCUMFERENCE = 2 * Math.PI * 40;

const SavedJobsSidebar: React.FC<SavedJobsSidebarProps> = ({
  savedJobs, appliedStatusByJob, activeLocation = null, onSelectLocation, onShowApplied,
}) => {
  const { info } = useToast();
  const notImplemented = () => info('Custom collections are coming soon.', 'Not available yet');

  // Until custom collections exist, group saved jobs by location — a real, clickable grouping.
  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    savedJobs.forEach((s) => {
      const location = s.job.location?.trim() || 'Location not specified';
      counts.set(location, (counts.get(location) ?? 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [savedJobs]);

  const breakdown = useMemo(() => {
    let applied = 0;
    let underReview = 0;
    let shortlisted = 0;
    savedJobs.forEach((s) => {
      const status = appliedStatusByJob[s.jobId];
      if (!status) return;
      if (status === 'UNDER_REVIEW') underReview += 1;
      else if (status === 'SHORTLISTED' || status === 'HIRED') shortlisted += 1;
      else applied += 1;
    });
    const total = savedJobs.length;
    return {
      total,
      appliedTotal: applied + underReview + shortlisted,
      rows: [
        { label: 'Applied', value: applied, color: '#3b82f6' },
        { label: 'Shortlisted', value: shortlisted, color: '#8b5cf6' },
        { label: 'Under Review', value: underReview, color: '#f59e0b' },
        { label: 'Not applied', value: total - applied - underReview - shortlisted, color: '#10b981' },
      ],
    };
  }, [savedJobs, appliedStatusByJob]);

  const lengths = breakdown.rows.map((row) => (breakdown.total > 0 ? (row.value / breakdown.total) * CIRCUMFERENCE : 0));
  const segments = breakdown.rows.map((row, i) => ({
    ...row,
    length: lengths[i],
    offset: lengths.slice(0, i).reduce((sum, len) => sum + len, 0),
  }));

  return (
    <div className="space-y-6">
      <div className="job-sidebar-card job-sidebar-card-violet" style={{ position: 'relative', overflow: 'hidden' }}>
        <h3 className="font-bold text-lg mb-2 job-sidebar-promo-title">Organize your saved jobs</h3>
        <p className="text-xs mb-6 job-sidebar-promo-text" style={{ lineHeight: 1.5, maxWidth: '70%' }}>
          Create collections to organize jobs and track opportunities better.
        </p>
        <button type="button" onClick={notImplemented} className="btn btn-outline btn-sm" style={{ position: 'relative', zIndex: 1 }}>
          <Plus size={16} /> Create Collection
        </button>
        <Bookmark size={20} className="job-sidebar-bookmark-decor" />
      </div>

      <div className="card">
        <h3 className="font-bold text-lg mb-1">Job Collections</h3>
        <p className="text-xs text-muted mb-5">Your saved jobs, grouped by location</p>
        {groups.length > 0 ? (
          <div className="space-y-4">
            {groups.map(([location, count], index) => {
              const color = GROUP_COLORS[index % GROUP_COLORS.length];
              const active = activeLocation === location;
              return (
                <button
                  key={location}
                  type="button"
                  className={`saved-jobs-group ${active ? 'is-active' : ''}`}
                  onClick={() => onSelectLocation?.(active ? null : location)}
                  aria-pressed={active}
                  title={active ? 'Show all saved jobs' : `Show saved jobs in ${location}`}
                >
                  <div className="job-sidebar-folder-icon" style={{ background: `${color}15`, color }}>
                    <Folder size={18} fill="currentColor" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm truncate">{location}</div>
                    <div className="text-xs text-muted">{count} {count === 1 ? 'job' : 'jobs'}</div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-muted">Save a few jobs and they'll be grouped here.</p>
        )}
      </div>

      <div className="card">
        <h3 className="font-bold text-lg mb-6">Saved Jobs Insights</h3>
        <div className="flex items-center gap-4 mb-6">
          <div className="saved-jobs-donut">
            <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }} aria-hidden="true">
              <circle cx="50" cy="50" r="40" fill="transparent" stroke="var(--border-light)" strokeWidth="16" />
              {segments.filter((s) => s.length > 0).map((s) => (
                <circle
                  key={s.label}
                  cx="50" cy="50" r="40" fill="transparent" stroke={s.color} strokeWidth="16"
                  strokeDasharray={`${s.length} ${CIRCUMFERENCE}`}
                  strokeDashoffset={-s.offset}
                />
              ))}
            </svg>
            <div className="saved-jobs-donut-center">
              <span className="font-extrabold">{breakdown.total}</span>
              <span className="text-xs text-muted">Total</span>
            </div>
          </div>
          <div className="flex-1 space-y-2 saved-jobs-legend">
            {breakdown.rows.map((row) => (
              <div key={row.label} className="flex items-center justify-between text-xs">
                <span className="dashboard-legend-item"><span className="dashboard-legend-dot" style={{ width: '0.5rem', height: '0.5rem', background: row.color }} /> {row.label}</span>
                <span className="flex items-center" style={{ gap: '0.375rem' }}><span>{row.value}</span> <span className="text-light" style={{ minWidth: '2rem', textAlign: 'right' }}>({percentOf(row.value, breakdown.total)}%)</span></span>
              </div>
            ))}
          </div>
        </div>

        <div className="alert alert-info">
          <div>
            {breakdown.appliedTotal > 0 ? (
              <>
                <p className="font-medium mb-2">
                  You've applied to {breakdown.appliedTotal} {breakdown.appliedTotal === 1 ? 'job' : 'jobs'} from your saved list.
                </p>
                <button type="button" className="dashboard-text-btn inline-flex items-center gap-1" onClick={onShowApplied}>
                  View Applied Jobs <ArrowRight size={12} />
                </button>
              </>
            ) : (
              <p className="font-medium">
                {breakdown.total > 0
                  ? "You haven't applied to any of your saved jobs yet."
                  : 'Jobs you save will be summarized here.'}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="alert alert-warning">
        <Lightbulb size={18} />
        <p>Tip: Regularly review your saved jobs and apply before the application deadlines.</p>
      </div>
    </div>
  );
};

export default SavedJobsSidebar;
