import React from 'react';
import { Lock } from 'lucide-react';

interface Props {
  value: string;
  onChange: (v: string) => void;
}

/** No "maximum response length" field exists on the backend (AssessmentQuestion has no such
 * field for DESCRIPTIVE questions) — omitted here rather than adding a control that couldn't be
 * wired to anything real; flagged as a backend contract gap in the Phase 4 report. */
const DescriptiveQuestionForm: React.FC<Props> = ({ value, onChange }) => (
  <div className="space-y-3 border-t border-light pt-4">
    <div className="form-group">
      <label className="form-label flex items-center gap-1.5"><Lock size={12} /> Grading Notes / Rubric (recruiter-only — never shown to candidates)</label>
      <textarea className="form-textarea" rows={4} value={value} onChange={e => onChange(e.target.value)}
                placeholder="What should a strong answer mention? Used only by you when manually reviewing responses." />
    </div>
    <div className="alert alert-info">Descriptive answers are free text, graded manually by a recruiter after submission — there's no automatic scoring for this question type.</div>
  </div>
);

export default DescriptiveQuestionForm;
