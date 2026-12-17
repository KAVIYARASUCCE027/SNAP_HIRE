import React, { useState } from 'react';
import { Code2, ListChecks, CheckSquare, Database, Bug, FileText, ArrowLeft } from 'lucide-react';
import { assessmentService } from '../../../../api/assessmentService';
import type {
  AssessmentQuestion, AssessmentTemplate, QuestionType, QuestionDifficulty, QuestionRequest,
  CodingProblemRequest, SqlProblemRequest, QuestionOptionRequest,
} from '../../../../api/assessmentService';
import { useToast } from '../../../../contexts/ToastContext';
import { getErrorMessage } from '../../../../api/client';
import CodingQuestionForm from './CodingQuestionForm';
import McqQuestionForm from './McqQuestionForm';
import SqlQuestionForm from './SqlQuestionForm';
import DescriptiveQuestionForm from './DescriptiveQuestionForm';

const TYPE_OPTIONS: { type: QuestionType; label: string; icon: React.ElementType; hint: string }[] = [
  { type: 'CODING', label: 'Coding', icon: Code2, hint: 'A function/program problem with visible and hidden test cases.' },
  { type: 'DEBUGGING', label: 'Debugging', icon: Bug, hint: 'Same as coding, but starter code contains a bug to fix.' },
  { type: 'SINGLE_CHOICE', label: 'Single Choice', icon: ListChecks, hint: 'Exactly one correct option.' },
  { type: 'MULTIPLE_SELECT', label: 'Multiple Select', icon: CheckSquare, hint: 'One or more correct options, optionally partial-scored.' },
  { type: 'SQL', label: 'SQL', icon: Database, hint: 'A query problem against a seeded schema, graded against a reference query.' },
  { type: 'DESCRIPTIVE', label: 'Descriptive', icon: FileText, hint: 'Free-text response, graded manually by the recruiter.' },
];

interface Props {
  templateId: string;
  sectionId: string;
  question: AssessmentQuestion | null;
  /** Called after ANY successful save (question metadata OR a test case add/update/delete) —
   * updates the parent's template state (section/question counts, marks) WITHOUT closing this
   * editor. Test cases specifically need this distinction: adding one should never bounce the
   * recruiter back to the section list, only "Back to Sections" should. */
  onTemplateSync: (updated: AssessmentTemplate) => void;
  onDone: () => void;
}

const toCodingProblemRequest = (q: AssessmentQuestion | null): CodingProblemRequest => ({
  problemStatement: q?.codingProblem?.problemStatement || '',
  inputFormat: q?.codingProblem?.inputFormat || '',
  outputFormat: q?.codingProblem?.outputFormat || '',
  constraints: q?.codingProblem?.constraints || '',
  explanation: q?.codingProblem?.explanation || '',
  difficulty: q?.codingProblem?.difficulty,
  tags: q?.codingProblem?.tags || [],
  executionMode: q?.codingProblem?.executionMode || 'STANDARD_INPUT',
  starterCode: q?.codingProblem?.starterCode || {},
  allowedLanguages: q?.codingProblem?.allowedLanguages || [],
  timeLimitMs: q?.codingProblem?.timeLimitMs ?? 2000,
  memoryLimitMb: q?.codingProblem?.memoryLimitMb ?? 256,
  partialScoringEnabled: q?.codingProblem?.partialScoringEnabled ?? false,
});

const toSqlProblemRequest = (q: AssessmentQuestion | null): SqlProblemRequest => ({
  problemStatement: q?.sqlProblem?.problemStatement || '',
  schemaScript: q?.sqlProblem?.schemaScript || '',
  seedDataScript: q?.sqlProblem?.seedDataScript || '',
  expectedResultQuery: q?.sqlProblem?.expectedResultQuery || '',
  resultOrderMatters: q?.sqlProblem?.resultOrderMatters ?? false,
  timeLimitMs: q?.sqlProblem?.timeLimitMs ?? 5000,
});

const toOptionRequests = (q: AssessmentQuestion | null): QuestionOptionRequest[] =>
  q?.options?.length ? q.options.map(o => ({ optionId: o.optionId, text: o.text, correct: o.correct }))
    : [{ text: '', correct: false }, { text: '', correct: false }];

const findQuestion = (template: AssessmentTemplate, sectionId: string, questionId: string): AssessmentQuestion | null => {
  const section = template.sections.find(s => s.sectionId === sectionId);
  return section?.questions.find(q => q.questionId === questionId) || null;
};

/**
 * Question type is fixed once created (switching CODING -> SQL mid-edit would discard the
 * problem entirely, which isn't a real edit, it's really "delete and add a different question") —
 * the type selector only appears when adding a brand-new question.
 */
const QuestionEditor: React.FC<Props> = ({ templateId, sectionId, question, onTemplateSync, onDone }) => {
  const { error, success } = useToast();
  const [currentQuestion, setCurrentQuestion] = useState<AssessmentQuestion | null>(question);
  const [type, setType] = useState<QuestionType | null>(question?.type ?? null);
  const [title, setTitle] = useState(question?.title || '');
  const [description, setDescription] = useState(question?.description || '');
  const [marks, setMarks] = useState(question ? String(question.marks) : '10');
  const [negativeMarks, setNegativeMarks] = useState(question ? String(question.negativeMarks) : '0');
  const [difficulty, setDifficulty] = useState<QuestionDifficulty | undefined>(question?.difficulty);
  const [tags, setTags] = useState<string>((question?.tags || []).join(', '));
  const [codingProblem, setCodingProblem] = useState<CodingProblemRequest>(toCodingProblemRequest(question));
  const [sqlProblem, setSqlProblem] = useState<SqlProblemRequest>(toSqlProblemRequest(question));
  const [options, setOptions] = useState<QuestionOptionRequest[]>(toOptionRequests(question));
  const [gradingGuidance, setGradingGuidance] = useState(question?.gradingGuidance || '');
  const [saving, setSaving] = useState(false);

  const isNew = !currentQuestion;

  /** Test cases save independently of the main form (their own dedicated endpoints) — this only
   * needs to refresh what this editor and its parent know about the template, never close it. */
  const handleTestCasesChanged = (updated: AssessmentTemplate) => {
    onTemplateSync(updated);
    if (currentQuestion) {
      setCurrentQuestion(findQuestion(updated, sectionId, currentQuestion.questionId));
    }
  };

  const handleSave = async () => {
    if (!type) return;
    if (!title.trim()) {
      error('Question title is required.');
      return;
    }
    const request: QuestionRequest = {
      type,
      title: title.trim(),
      description: description.trim() || undefined,
      marks: marks === '' ? undefined : Number(marks),
      negativeMarks: negativeMarks === '' ? undefined : Number(negativeMarks),
      difficulty,
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
    };
    // The question-level difficulty selector above is the one control shown for it; mirror it
    // onto the nested problem so the two fields (AssessmentQuestion.difficulty and
    // CodingProblem.difficulty on the backend) don't silently disagree.
    if (type === 'CODING' || type === 'DEBUGGING') request.codingProblem = { ...codingProblem, difficulty };
    if (type === 'SQL') request.sqlProblem = sqlProblem;
    if (type === 'SINGLE_CHOICE' || type === 'MULTIPLE_SELECT') request.options = options;
    if (type === 'DESCRIPTIVE') request.gradingGuidance = gradingGuidance.trim() || undefined;

    setSaving(true);
    try {
      const updated = currentQuestion
        ? await assessmentService.updateQuestion(templateId, sectionId, currentQuestion.questionId, request)
        : await assessmentService.addQuestion(templateId, sectionId, request);
      onTemplateSync(updated);
      const saved = findQuestion(updated, sectionId, currentQuestion?.questionId || updated.sections.find(s => s.sectionId === sectionId)!.questions.slice(-1)[0].questionId);
      setCurrentQuestion(saved);
      success(isNew ? 'Question added — add test cases below, or go back to sections when done.' : 'Question saved.');
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!type) {
    return (
      <div className="space-y-4">
        <button className="btn btn-ghost btn-sm" onClick={onDone}><ArrowLeft size={14} /> Back</button>
        <h3 className="font-bold">Choose a Question Type</h3>
        <div className="grid grid-cols-3 gap-3">
          {TYPE_OPTIONS.map(opt => (
            <button key={opt.type} className="card card-hover p-4 text-left" style={{ cursor: 'pointer' }} onClick={() => setType(opt.type)}>
              <opt.icon size={20} className="text-primary-600 mb-2" />
              <div className="font-semibold text-sm">{opt.label}</div>
              <div className="text-xs text-muted mt-1">{opt.hint}</div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <button className="btn btn-ghost btn-sm" onClick={onDone}><ArrowLeft size={14} /> Back to Sections</button>
        <span className="badge badge-secondary">{TYPE_OPTIONS.find(o => o.type === type)?.label}</span>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="form-group" style={{ gridColumn: 'span 2' }}>
          <label className="form-label">Question Title *</label>
          <input className="form-input" value={title} onChange={e => setTitle(e.target.value)} />
        </div>
        <div className="form-group" style={{ gridColumn: 'span 2' }}>
          <label className="form-label">{type === 'CODING' || type === 'DEBUGGING' || type === 'SQL' ? 'Short Summary (shown above the full problem statement)' : 'Question Text'}</label>
          <textarea className="form-textarea" value={description} onChange={e => setDescription(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Marks</label>
          <input type="number" min={0} step="0.5" className="form-input" value={marks} onChange={e => setMarks(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Negative Marks</label>
          <input type="number" min={0} step="0.5" className="form-input" value={negativeMarks} onChange={e => setNegativeMarks(e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Difficulty</label>
          <select className="form-select" value={difficulty || ''} onChange={e => setDifficulty(e.target.value ? e.target.value as QuestionDifficulty : undefined)}>
            <option value="">Not set</option>
            <option value="EASY">Easy</option>
            <option value="MEDIUM">Medium</option>
            <option value="HARD">Hard</option>
          </select>
        </div>
        <div className="form-group">
          <label className="form-label">Tags (comma-separated)</label>
          <input className="form-input" value={tags} onChange={e => setTags(e.target.value)} placeholder="arrays, strings" />
        </div>
      </div>

      {(type === 'CODING' || type === 'DEBUGGING') && (
        <CodingQuestionForm
          value={codingProblem} onChange={setCodingProblem}
          templateId={templateId} sectionId={sectionId} question={currentQuestion}
          onTestCasesChanged={handleTestCasesChanged}
        />
      )}
      {type === 'SQL' && <SqlQuestionForm value={sqlProblem} onChange={setSqlProblem} />}
      {(type === 'SINGLE_CHOICE' || type === 'MULTIPLE_SELECT') && (
        <McqQuestionForm type={type} options={options} onChange={setOptions} />
      )}
      {type === 'DESCRIPTIVE' && <DescriptiveQuestionForm value={gradingGuidance} onChange={setGradingGuidance} />}

      <div className="flex items-center gap-3 pt-2 border-t border-light">
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving…' : isNew ? 'Add Question' : 'Save Question'}
        </button>
        <button className="btn btn-ghost" onClick={onDone}>{isNew ? 'Discard' : 'Back to Sections'}</button>
      </div>
    </div>
  );
};

export default QuestionEditor;
