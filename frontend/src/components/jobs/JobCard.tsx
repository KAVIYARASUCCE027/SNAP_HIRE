import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MapPin, Briefcase, Clock, DollarSign, IndianRupee, Bookmark, BookmarkPlus } from 'lucide-react';
import type { Job } from '../../api/jobService';
import CompanyLogo from './CompanyLogo';
import {
  formatEmploymentType, formatExperience, formatRelativeTime, formatSalaryRange, formatWorkMode,
} from '../../utils/format';

interface JobCardProps {
  job: Job;
  isSaved?: boolean;
  onSave?: (jobId: string) => void;
  className?: string;
  onClick?: () => void;
  showMoreOptions?: boolean;
}

const WORK_MODE_CLASS: Record<string, string> = {
  REMOTE: 'job-card-workmode-remote',
  HYBRID: 'job-card-workmode-hybrid',
};

/* ─── Card Component ─────────────────────────────────────────── */
const JobCard: React.FC<JobCardProps> = ({ job, isSaved = false, onSave, className = '', onClick }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Inside the candidate workspace, open the job there too rather than dropping the candidate
  // out of their dashboard onto the public job page.
  const jobPath = `${pathname.startsWith('/candidate') ? '/candidate/jobs' : '/jobs'}/${job.jobId || job.id}`;

  const handleCardClick = () => {
    if (onClick) { onClick(); return; }
    navigate(jobPath);
  };

  const handleSave = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onSave) onSave(job.id);
  };

  const handleApply = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    navigate(jobPath);
  };

  const workModeLabel = formatWorkMode(job.workMode) || 'On-site';
  const employmentLabel = formatEmploymentType(job.employmentType);
  const experienceLabel = formatExperience(job.minExperienceYears, job.maxExperienceYears);
  const salaryLabel = formatSalaryRange(job.minSalary, job.maxSalary, job.currency);
  const postedLabel = formatRelativeTime(job.createdAt);
  const isRupee = !job.currency || ['₹', 'INR', 'RS', 'RS.'].includes(job.currency.trim().toUpperCase());
  const SalaryIcon = isRupee ? IndianRupee : DollarSign;

  return (
    <div
      onClick={handleCardClick}
      className={`job-card-tile ${className}`}
      role="article"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && handleCardClick()}
      aria-label={`${job.title} at ${job.companyName}`}
    >
      <div className="flex gap-4 items-start">
        <div className="job-card-logo-box">
          <CompanyLogo name={job.companyName} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 mb-1">
            <span className="text-xs font-semibold text-secondary">{job.companyName}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="#3b82f6"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
          </div>
          <h3 className="job-card-title truncate">{job.title}</h3>
          <div className="flex flex-wrap items-center gap-4">
            {job.location && <span className="job-card-meta-item"><MapPin size={12} className="text-light" /> {job.location}</span>}
            {employmentLabel && <span className="job-card-meta-item"><Briefcase size={12} className="text-light" /> {employmentLabel}</span>}
            {experienceLabel && <span className="job-card-meta-item"><Clock size={12} className="text-light" /> {experienceLabel}</span>}
            {salaryLabel ? (
              <span className="job-card-meta-item job-card-meta-item-strong"><SalaryIcon size={12} className="text-light" /> {salaryLabel}</span>
            ) : (
              <span className="job-card-meta-item"><SalaryIcon size={12} className="text-light" /> Salary not disclosed</span>
            )}
          </div>
        </div>

        <div className="flex flex-col items-end gap-2 flex-shrink-0">
          <div className="flex items-center gap-2">
            {postedLabel && <span className="text-xs text-light" style={{ whiteSpace: 'nowrap' }}>{postedLabel}</span>}
            <button
              type="button"
              onClick={handleSave}
              className={`job-card-save-btn ${isSaved ? 'saved' : ''}`}
              aria-label={isSaved ? 'Remove from saved jobs' : 'Save job'}
              aria-pressed={isSaved}
              title={isSaved ? 'Remove from saved jobs' : 'Save job'}
            >
              {isSaved ? <Bookmark size={14} fill="currentColor" /> : <BookmarkPlus size={14} />}
            </button>
          </div>
          <span className={`job-card-workmode-badge ${WORK_MODE_CLASS[job.workMode || ''] || ''}`}>{workModeLabel}</span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex flex-wrap gap-2 flex-1">
          {(job.skills || []).slice(0, 5).map((skill) => (
            <span key={skill} className="job-card-skill-chip">{skill}</span>
          ))}
          {(job.skills?.length || 0) > 5 && (
            <span className="text-xs text-light" style={{ padding: '0.25rem 0.375rem' }}>+{job.skills!.length - 5} more</span>
          )}
        </div>

        <button type="button" onClick={handleApply} className="btn btn-primary btn-sm" aria-label={`Apply for ${job.title}`}>
          Apply Now →
        </button>
      </div>
    </div>
  );
};

export default JobCard;
