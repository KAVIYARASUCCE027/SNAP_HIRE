import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { QuestionOptionRequest, QuestionType } from '../../../../api/assessmentService';

interface Props {
  type: Extract<QuestionType, 'SINGLE_CHOICE' | 'MULTIPLE_SELECT'>;
  options: QuestionOptionRequest[];
  onChange: (options: QuestionOptionRequest[]) => void;
}

/**
 * Real answer-key correctness lives only here in the recruiter's own editor — the presentation-only
 * preview redaction (utils/assessmentPreviewRedaction.ts, NOT a security boundary — see its
 * file-level warning) has no `correct` field on its option type at all, so there's no code path in
 * the recruiter's own preview screen that could accidentally render it.
 */
const McqQuestionForm: React.FC<Props> = ({ type, options, onChange }) => {
  const setOption = (index: number, patch: Partial<QuestionOptionRequest>) => {
    const next = options.map((o, i) => i === index ? { ...o, ...patch } : o);
    onChange(next);
  };

  const toggleCorrect = (index: number) => {
    if (type === 'SINGLE_CHOICE') {
      onChange(options.map((o, i) => ({ ...o, correct: i === index })));
    } else {
      setOption(index, { correct: !options[index].correct });
    }
  };

  const addOption = () => onChange([...options, { text: '', correct: false }]);
  const removeOption = (index: number) => onChange(options.filter((_, i) => i !== index));

  const correctCount = options.filter(o => o.correct).length;

  return (
    <div className="space-y-3 border-t border-light pt-4">
      <label className="form-label">
        Options {type === 'SINGLE_CHOICE' ? '(exactly one correct)' : '(one or more correct)'}
      </label>
      {options.map((opt, i) => (
        <div key={opt.optionId || i} className="flex items-center gap-2">
          <input
            type={type === 'SINGLE_CHOICE' ? 'radio' : 'checkbox'}
            name="mcq-correct"
            checked={opt.correct}
            onChange={() => toggleCorrect(i)}
            title="Mark as correct"
          />
          <input className="form-input flex-1" placeholder={`Option ${i + 1}`} value={opt.text}
                 onChange={e => setOption(i, { text: e.target.value })} />
          {options.length > 2 && (
            <button className="btn btn-ghost btn-icon btn-sm" onClick={() => removeOption(i)}><Trash2 size={14} className="text-danger" /></button>
          )}
        </div>
      ))}
      <button className="btn btn-outline btn-sm" onClick={addOption}><Plus size={13} /> Add Option</button>
      {correctCount === 0 && <p className="form-hint" style={{ color: 'var(--warning-600)' }}>Mark at least one option correct before publishing.</p>}
      {type === 'SINGLE_CHOICE' && correctCount > 1 && <p className="form-hint" style={{ color: 'var(--danger-600)' }}>Single-choice questions need exactly one correct option.</p>}
    </div>
  );
};

export default McqQuestionForm;
