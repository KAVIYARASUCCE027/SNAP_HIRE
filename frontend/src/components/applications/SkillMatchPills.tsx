import React from 'react';
import { Check, X } from 'lucide-react';

/** Matched/missing skill pills — shared between the recruiter detail view and the candidate's
 * self-check tool. */
const SkillMatchPills: React.FC<{ matched: string[]; missing: string[] }> = ({ matched, missing }) => (
  <div className="flex flex-wrap gap-2">
    {matched.map(skill => (
      <span key={`m-${skill}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-success-100 text-success-700">
        <Check size={12} /> {skill}
      </span>
    ))}
    {missing.map(skill => (
      <span key={`x-${skill}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-danger-100 text-danger-700">
        <X size={12} /> {skill}
      </span>
    ))}
    {matched.length === 0 && missing.length === 0 && (
      <span className="text-xs italic text-muted">None listed on the job.</span>
    )}
  </div>
);

export default SkillMatchPills;
