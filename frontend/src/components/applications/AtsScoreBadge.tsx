import React from 'react';

type MatchCategory = 'EXCELLENT' | 'STRONG' | 'POTENTIAL' | 'LOW';
type AtsStatus = 'PENDING' | 'SCORED' | 'FAILED' | 'NO_RESUME';

const CATEGORY_STYLES: Record<MatchCategory, string> = {
  EXCELLENT: 'bg-success-100 text-success-700',
  STRONG: 'bg-info-100 text-info-700',
  POTENTIAL: 'bg-warning-100 text-warning-700',
  LOW: 'bg-danger-100 text-danger-700',
};

const CATEGORY_LABELS: Record<MatchCategory, string> = {
  EXCELLENT: 'Excellent Match',
  STRONG: 'Strong Match',
  POTENTIAL: 'Potential Match',
  LOW: 'Low Match',
};

interface AtsScoreBadgeProps {
  status?: AtsStatus;
  score?: number;
  category?: MatchCategory;
  /** Compact renders just "94% · Excellent" for table rows; full adds the score prominently for detail headers. */
  variant?: 'compact' | 'full';
}

/**
 * Renders the ATS's screening signal — never a hiring decision, just what the recruiter's own
 * dashboard filters/sorts by. PENDING and FAILED get their own honest, non-alarming treatment
 * rather than a blank cell, so a recruiter isn't left wondering whether something is broken.
 */
const AtsScoreBadge: React.FC<AtsScoreBadgeProps> = ({ status, score, category, variant = 'compact' }) => {
  if (status === 'NO_RESUME') {
    return <span className="text-xs italic text-muted">No resume attached</span>;
  }
  if (status === 'PENDING' || status === undefined) {
    return <span className="text-xs italic text-muted">ATS Processing…</span>;
  }
  if (status === 'FAILED' || !category || score === undefined) {
    return <span className="text-xs italic text-muted">ATS unavailable — review manually</span>;
  }

  if (variant === 'full') {
    return (
      <div className="flex items-center gap-3">
        <span className="text-3xl font-bold text-primary-900">{Math.round(score)}%</span>
        <span className={`px-3 py-1 rounded-full text-xs font-bold ${CATEGORY_STYLES[category]}`}>
          {CATEGORY_LABELS[category]}
        </span>
      </div>
    );
  }

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${CATEGORY_STYLES[category]}`}>
      {Math.round(score)}% · {CATEGORY_LABELS[category].replace(' Match', '')}
    </span>
  );
};

export default AtsScoreBadge;
