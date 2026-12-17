import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, Code2, ListChecks, CheckSquare, Database, Bug, FileText, Clock } from 'lucide-react';
import { assessmentService } from '../../../api/assessmentService';
import type { AssessmentTemplate } from '../../../api/assessmentService';
import { toCandidateSafeQuestion } from '../../../utils/assessmentPreviewRedaction';
import type { AssessmentQuestionCandidateView } from '../../../utils/assessmentPreviewRedaction';
import { getErrorMessage } from '../../../api/client';

const TYPE_ICON: Record<string, React.ElementType> = {
  CODING: Code2, DEBUGGING: Bug, SINGLE_CHOICE: ListChecks, MULTIPLE_SELECT: CheckSquare, SQL: Database, DESCRIPTIVE: FileText,
};

/**
 * Renders every question through toCandidateSafeQuestion — this is a static content preview, not
 * a real attempt (no timer, no fullscreen, no submission; that's the Phase 8 candidate workspace).
 * Its only job here is letting a recruiter sanity-check exactly what a candidate would see,
 * including confirming hidden test cases/correct answers/reference queries/grading notes never
 * appear — the banner below exists specifically so this can never be mistaken for a real attempt.
 */
const AssessmentPreview: React.FC = () => {
  const { templateId } = useParams<{ templateId: string }>();
  const navigate = useNavigate();
  const [template, setTemplate] = useState<AssessmentTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!templateId) return;
    assessmentService.get(templateId)
      .then(setTemplate)
      .catch(err => setLoadError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [templateId]);

  if (loading) {
    return <div className="max-w-3xl mx-auto"><div className="skeleton h-96 rounded-xl"></div></div>;
  }
  if (loadError || !template) {
    return (
      <div className="max-w-3xl mx-auto empty-state card p-12">
        <div className="empty-state-title">Couldn't load this assessment</div>
        <div className="empty-state-text">{loadError}</div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <button className="btn btn-ghost btn-sm btn-icon" onClick={() => navigate(-1)}><ArrowLeft size={18} /></button>
        <h1 className="text-lg font-bold">Assessment Preview</h1>
      </div>

      <div className="alert alert-warning" style={{ fontWeight: 700 }}>
        <Eye size={16} /> RECRUITER PREVIEW — this is a read-only content preview, not a real candidate attempt. Hidden test cases, correct answers, reference queries, and grading notes are never shown, exactly as a real candidate would see it.
      </div>

      <div className="card p-6">
        <h2 className="text-xl font-bold mb-1">{template.title}</h2>
        {template.description && <p className="text-muted mb-3">{template.description}</p>}
        <div className="flex items-center gap-4 text-sm text-secondary mb-3">
          {template.durationMinutes && <span className="inline-flex items-center gap-1"><Clock size={14} /> {template.durationMinutes} minutes</span>}
          <span>{template.totalQuestionCount} question(s)</span>
          <span>{template.totalMarks} marks total</span>
        </div>
        {template.instructions && (
          <div className="alert alert-info" style={{ whiteSpace: 'pre-line' }}>{template.instructions}</div>
        )}
      </div>

      {template.sections.map(section => (
        <div key={section.sectionId} className="card p-6">
          <h3 className="font-bold text-lg mb-1">{section.title}</h3>
          {section.description && <p className="text-sm text-muted mb-4">{section.description}</p>}
          <div className="space-y-4">
            {section.questions.map((q, i) => {
              const view: AssessmentQuestionCandidateView = toCandidateSafeQuestion(q);
              const Icon = TYPE_ICON[view.type] || FileText;
              return (
                <div key={view.questionId} className="border border-light rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Icon size={16} className="text-primary-600" />
                    <span className="font-semibold text-sm">Q{i + 1}. {view.title}</span>
                    <span className="badge badge-secondary ml-auto">{view.marks} marks</span>
                  </div>
                  {view.description && <p className="text-sm text-secondary mb-2" style={{ whiteSpace: 'pre-line' }}>{view.description}</p>}

                  {view.codingProblem && (
                    <div className="text-sm space-y-2">
                      <p style={{ whiteSpace: 'pre-line' }}>{view.codingProblem.problemStatement}</p>
                      {view.codingProblem.constraints && <p className="text-xs text-muted">Constraints: {view.codingProblem.constraints}</p>}
                      <div className="flex flex-wrap gap-1">
                        {view.codingProblem.allowedLanguages.map(l => <span key={l} className="badge badge-outline">{l}</span>)}
                      </div>
                      {view.codingProblem.sampleTestCases.length > 0 && (
                        <div>
                          <div className="text-xs font-semibold text-muted mb-1">Sample Test Case(s)</div>
                          {view.codingProblem.sampleTestCases.map(tc => (
                            <div key={tc.testCaseId} className="text-xs p-2 bg-muted rounded-lg mb-1">
                              <code>Input: {tc.input}</code><br /><code>Output: {tc.expectedOutput}</code>
                            </div>
                          ))}
                        </div>
                      )}
                      <p className="text-xs italic text-muted">Hidden test cases exist but are not shown here — exactly as a candidate would experience it.</p>
                    </div>
                  )}

                  {view.sqlProblem && (
                    <div className="text-sm space-y-2">
                      <p style={{ whiteSpace: 'pre-line' }}>{view.sqlProblem.problemStatement}</p>
                      <div className="text-xs p-2 bg-muted rounded-lg font-mono">{view.sqlProblem.schemaScript}</div>
                    </div>
                  )}

                  {view.options.length > 0 && (
                    <div className="space-y-1.5">
                      {view.options.map(opt => (
                        <label key={opt.optionId} className="flex items-center gap-2 text-sm">
                          <input type={view.type === 'SINGLE_CHOICE' ? 'radio' : 'checkbox'} disabled name={`preview-${view.questionId}`} />
                          {opt.text}
                        </label>
                      ))}
                    </div>
                  )}

                  {view.type === 'DESCRIPTIVE' && (
                    <textarea className="form-textarea" disabled placeholder="Candidate's free-text response would go here." />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};

export default AssessmentPreview;
