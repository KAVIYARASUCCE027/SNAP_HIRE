import React from 'react';
import type { CategoryScore } from '../../api/atsService';

/** One line of the ATS score breakdown — shared between the recruiter detail view and the
 * candidate's self-check tool, so the two surfaces can never visually drift apart. */
const AtsCategoryRow: React.FC<{ category?: CategoryScore }> = ({ category }) => {
  if (!category) return null;
  const pct = category.maxScore > 0 ? (category.score / category.maxScore) * 100 : 0;
  return (
    <div className="py-2.5 border-b border-light last:border-0">
      <div className="flex justify-between items-baseline mb-1">
        <span className="text-sm font-semibold text-primary-900">{category.label}</span>
        <span className="text-sm font-bold text-secondary-700">{category.score}/{category.maxScore}</span>
      </div>
      <div className="w-full h-1.5 rounded-full bg-secondary-100 overflow-hidden mb-1">
        <div className="h-full rounded-full bg-primary-500" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-muted">{category.detail}</p>
    </div>
  );
};

export default AtsCategoryRow;
