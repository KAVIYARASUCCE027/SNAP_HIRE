import React, { useEffect, useState } from 'react';
import { assessmentService } from '../../../../api/assessmentService';
import type { AssessmentTemplate } from '../../../../api/assessmentService';
import { useToast } from '../../../../contexts/ToastContext';
import { getErrorMessage } from '../../../../api/client';

/**
 * Matches the languages the original spec names as an initial, achievable set once a real
 * execution engine exists (Phase 9) — not implying any of them are actually runnable yet. This
 * list is just what a recruiter can flag as "allowed" on the template; nothing here executes code.
 */
const AVAILABLE_LANGUAGES = [
  { id: 'python', label: 'Python' },
  { id: 'java', label: 'Java' },
  { id: 'cpp', label: 'C++' },
  { id: 'javascript', label: 'JavaScript' },
];

interface Props {
  template: AssessmentTemplate;
  locked: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onUpdated: (updated: AssessmentTemplate) => void;
}

/**
 * Fields intentionally NOT here, despite being requested in the original brief: negative marking
 * (that's per-question — see each question's own `negativeMarks` field in the Sections &
 * Questions tab, not a template-wide toggle), fullscreen requirement, proctoring configuration,
 * and warning limits. None of those have a backend field yet — they belong to the verification/
 * proctoring phases (7 and 10), which this pass explicitly does not implement. Adding controls
 * for them now would be exactly the "placeholder that does nothing" the project's own
 * instructions rule out.
 */
const SettingsTab: React.FC<Props> = ({ template, locked, onDirtyChange, onUpdated }) => {
  const { error } = useToast();
  const [languages, setLanguages] = useState<string[]>(template.allowedLanguages);
  const [randomizeQuestions, setRandomizeQuestions] = useState(template.randomizeQuestions);
  const [randomizeMcqOptions, setRandomizeMcqOptions] = useState(template.randomizeMcqOptions);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLanguages(template.allowedLanguages);
    setRandomizeQuestions(template.randomizeQuestions);
    setRandomizeMcqOptions(template.randomizeMcqOptions);
    onDirtyChange(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template.templateId]);

  const toggleLanguage = (id: string) => {
    setLanguages(prev => {
      const next = prev.includes(id) ? prev.filter(l => l !== id) : [...prev, id];
      onDirtyChange(true);
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await assessmentService.update(template.templateId, {
        title: template.title,
        description: template.description,
        instructions: template.instructions,
        jobId: template.jobId,
        durationMinutes: template.durationMinutes,
        defaultMaxAttempts: template.defaultMaxAttempts,
        allowedLanguages: languages,
        randomizeQuestions,
        randomizeMcqOptions,
      });
      onUpdated(updated);
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6" style={{ maxWidth: '38rem' }}>
      <div className="form-group">
        <label className="form-label">Allowed Programming Languages</label>
        <p className="form-hint mb-2">Applies to coding and debugging questions that don't set their own language list.</p>
        <div className="flex flex-wrap gap-2">
          {AVAILABLE_LANGUAGES.map(lang => (
            <label key={lang.id} className={`badge ${languages.includes(lang.id) ? 'badge-primary' : 'badge-outline'}`}
                   style={{ cursor: locked ? 'not-allowed' : 'pointer', textTransform: 'none' }}>
              <input type="checkbox" className="form-checkbox" style={{ marginRight: '0.375rem' }}
                     checked={languages.includes(lang.id)} disabled={locked}
                     onChange={() => toggleLanguage(lang.id)} />
              {lang.label}
            </label>
          ))}
        </div>
      </div>

      <label className="form-checkbox-wrapper">
        <input type="checkbox" className="form-checkbox" checked={randomizeQuestions} disabled={locked}
               onChange={e => { setRandomizeQuestions(e.target.checked); onDirtyChange(true); }} />
        <div>
          <div className="font-semibold text-sm">Randomize question order</div>
          <div className="text-xs text-muted">Each candidate sees this assessment's questions in a different order.</div>
        </div>
      </label>

      <label className="form-checkbox-wrapper">
        <input type="checkbox" className="form-checkbox" checked={randomizeMcqOptions} disabled={locked}
               onChange={e => { setRandomizeMcqOptions(e.target.checked); onDirtyChange(true); }} />
        <div>
          <div className="font-semibold text-sm">Randomize MCQ option order</div>
          <div className="text-xs text-muted">Shuffles single-choice/multiple-select options per candidate.</div>
        </div>
      </label>

      <div className="alert alert-info">
        Negative marking is set per-question in the Sections &amp; Questions tab, not here.
      </div>

      {!locked && (
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save Settings'}
        </button>
      )}
    </div>
  );
};

export default SettingsTab;
