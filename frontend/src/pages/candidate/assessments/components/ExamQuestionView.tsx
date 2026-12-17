import React from 'react';
import type { CandidateAnswer, CodeRunResult, WorkspaceQuestion } from '../../../../api/assessmentAttemptService';
import CodingWorkspace from './CodingWorkspace';

interface Props {
  attemptId: string;
  item: WorkspaceQuestion;
  index: number;
  total: number;
  answer?: CandidateAnswer;
  onChange: (patch: Partial<CandidateAnswer>, immediate: boolean) => void;
  /** Coding/debugging: the latest "Submit" of this question. */
  lastSubmission?: CodeRunResult;
  onCodeSubmitted?: (result: CodeRunResult) => void;
  /** Run/submit found the attempt already over (time up or terminated). */
  onAttemptEnded?: () => void;
}

const TYPE_LABEL: Record<string, string> = {
  SINGLE_CHOICE: 'Single choice',
  MULTIPLE_SELECT: 'Multiple select',
  CODING: 'Coding',
  DEBUGGING: 'Debugging',
  SQL: 'SQL',
  DESCRIPTIVE: 'Written answer',
};

/** Tab inserts four spaces instead of moving focus out of the code editor. */
const handleCodeKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, apply: (value: string) => void) => {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  const el = e.currentTarget;
  const { selectionStart, selectionEnd, value } = el;
  const next = `${value.slice(0, selectionStart)}    ${value.slice(selectionEnd)}`;
  apply(next);
  requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = selectionStart + 4; });
};

const ExamQuestionView: React.FC<Props> = ({
  attemptId, item, index, total, answer, onChange, lastSubmission, onCodeSubmitted, onAttemptEnded,
}) => {
  const q = item.question;
  const selected = new Set(answer?.selectedOptionIds ?? []);
  const judged = (q.type === 'CODING' || q.type === 'DEBUGGING') && !!q.codingProblem;

  return (
    <div className={`px-question space-y-5 ${judged ? 'px-question-wide' : ''}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted font-semibold">
        <span>Question {index + 1} of {total}</span>
        <span>·</span>
        <span>{item.sectionTitle}</span>
        <span className="chip">{TYPE_LABEL[q.type] ?? q.type}</span>
        <span className="chip chip-info">{q.marks} mark{q.marks === 1 ? '' : 's'}</span>
        {q.negativeMarks > 0 && <span className="chip chip-warning">−{q.negativeMarks} if wrong</span>}
      </div>

      <div>
        <h2 className="text-xl font-bold mb-2">{q.title}</h2>
        {q.description && <p className="text-secondary whitespace-pre-line leading-relaxed">{q.description}</p>}
      </div>

      {(q.type === 'SINGLE_CHOICE' || q.type === 'MULTIPLE_SELECT') && (
        <div className="space-y-2" role={q.type === 'SINGLE_CHOICE' ? 'radiogroup' : 'group'}>
          {q.type === 'MULTIPLE_SELECT' && <p className="text-xs text-muted">Select all that apply.</p>}
          {q.options.map(option => {
            const isSelected = selected.has(option.optionId);
            return (
              <label key={option.optionId} className={`px-option ${isSelected ? 'selected' : ''}`}>
                <input
                  type={q.type === 'SINGLE_CHOICE' ? 'radio' : 'checkbox'}
                  name={`q-${q.questionId}`}
                  checked={isSelected}
                  onChange={() => {
                    if (q.type === 'SINGLE_CHOICE') {
                      onChange({ selectedOptionIds: [option.optionId] }, true);
                    } else {
                      const next = new Set(selected);
                      if (next.has(option.optionId)) next.delete(option.optionId); else next.add(option.optionId);
                      onChange({ selectedOptionIds: [...next] }, true);
                    }
                  }}
                />
                <span className="text-sm">{option.text}</span>
              </label>
            );
          })}
        </div>
      )}

      {judged && (
        <CodingWorkspace
          attemptId={attemptId}
          item={item}
          answer={answer}
          lastSubmission={lastSubmission}
          onChange={onChange}
          onSubmitted={result => onCodeSubmitted?.(result)}
          onAttemptEnded={() => onAttemptEnded?.()}
        />
      )}

      {q.sqlProblem && (
        <div className="card p-4 space-y-3 text-sm">
          {q.sqlProblem.problemStatement && <p className="whitespace-pre-line leading-relaxed">{q.sqlProblem.problemStatement}</p>}
          {q.sqlProblem.schemaScript && <div><div className="font-semibold text-xs text-muted mb-1">Schema</div><pre className="px-pre">{q.sqlProblem.schemaScript}</pre></div>}
          {q.sqlProblem.seedDataScript && <div><div className="font-semibold text-xs text-muted mb-1">Sample data</div><pre className="px-pre">{q.sqlProblem.seedDataScript}</pre></div>}
        </div>
      )}

      {q.type === 'SQL' && (
        <textarea
          className="px-code"
          style={{ minHeight: '12rem' }}
          spellCheck={false}
          value={answer?.code ?? ''}
          placeholder="SELECT ..."
          onChange={e => onChange({ code: e.target.value }, false)}
          onKeyDown={e => handleCodeKeyDown(e, value => onChange({ code: value }, false))}
        />
      )}

      {q.type === 'DESCRIPTIVE' && (
        <textarea
          className="form-textarea"
          rows={10}
          value={answer?.textAnswer ?? ''}
          placeholder="Type your answer"
          onChange={e => onChange({ textAnswer: e.target.value }, false)}
        />
      )}
    </div>
  );
};

export default ExamQuestionView;
