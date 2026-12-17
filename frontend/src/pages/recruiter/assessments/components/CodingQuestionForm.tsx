import React, { useState } from 'react';
import { Plus, Trash2, Eye, EyeOff, FlaskConical } from 'lucide-react';
import { assessmentService } from '../../../../api/assessmentService';
import type { AssessmentQuestion, AssessmentTemplate, CodingProblemRequest, TestCaseRequest } from '../../../../api/assessmentService';
import type { CodeEvaluation } from '../../../../api/assessmentAttemptService';
import { useToast } from '../../../../contexts/ToastContext';
import { useConfirm } from '../../../../hooks/useConfirm';
import { getErrorMessage } from '../../../../api/client';
import CodeEditor from '../../../../components/code/CodeEditor';
import CodeRunResults from '../../../../components/code/CodeRunResults';
import { languageLabel } from '../../../../components/code/codeFormat';

const LANGUAGES = ['python', 'java', 'cpp', 'javascript'];

/** One line in the test case list: line breaks shown as ↵ instead of silently collapsing. */
const preview = (text?: string) => (text ?? '').replace(/\r?\n/g, ' ↵ ');

interface Props {
  value: CodingProblemRequest;
  onChange: (v: CodingProblemRequest) => void;
  templateId: string;
  sectionId: string;
  question: AssessmentQuestion | null;
  onTestCasesChanged: (updated: AssessmentTemplate) => void;
}

/**
 * Test cases are NOT part of `value`/`onChange` — they save instantly through their own
 * dedicated endpoints (assessmentService.add/update/deleteTestCase), matching the backend's own
 * separation (CodingProblemRequest has no `testCases` field at all). That only works once this
 * question has a real id, i.e. after it's been saved at least once — a brand-new question shows a
 * "save first" notice here instead of a broken add-test-case form.
 */
const CodingQuestionForm: React.FC<Props> = ({ value, onChange, templateId, sectionId, question, onTestCasesChanged }) => {
  const { error, success } = useToast();
  const [askConfirm, confirmDialog] = useConfirm();
  const [addingCase, setAddingCase] = useState<{ hidden: boolean } | null>(null);
  const [draftInput, setDraftInput] = useState('');
  const [draftOutput, setDraftOutput] = useState('');
  const [draftExplanation, setDraftExplanation] = useState('');
  const [draftMarks, setDraftMarks] = useState('1');
  const [busy, setBusy] = useState(false);
  // "Test your solution": a reference solution judged like a candidate's submission.
  const [solutionLanguage, setSolutionLanguage] = useState(value.allowedLanguages?.[0] || 'python');
  const [solutions, setSolutions] = useState<Record<string, string>>({});
  const [testRun, setTestRun] = useState<{ evaluation: CodeEvaluation; id: number } | null>(null);
  const [testRunError, setTestRunError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const set = <K extends keyof CodingProblemRequest>(key: K, v: CodingProblemRequest[K]) => onChange({ ...value, [key]: v });

  const toggleLanguage = (lang: string) => {
    const langs = value.allowedLanguages || [];
    set('allowedLanguages', langs.includes(lang) ? langs.filter(l => l !== lang) : [...langs, lang]);
  };

  const setStarterCode = (lang: string, code: string) => {
    set('starterCode', { ...(value.starterCode || {}), [lang]: code });
  };

  const resetDraft = () => {
    setAddingCase(null); setDraftInput(''); setDraftOutput(''); setDraftExplanation(''); setDraftMarks('1');
  };

  const handleAddTestCase = async () => {
    if (!question) return;
    const request: TestCaseRequest = {
      hidden: addingCase!.hidden, input: draftInput, expectedOutput: draftOutput,
      explanation: draftExplanation || undefined, marks: draftMarks ? Number(draftMarks) : 0,
    };
    setBusy(true);
    try {
      const updated = await assessmentService.addTestCase(templateId, sectionId, question.questionId, request);
      onTestCasesChanged(updated);
      success('Test case added.');
      resetDraft();
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTestCase = async (testCaseId: string) => {
    if (!question) return;
    const confirmed = await askConfirm({
      title: 'Delete this test case?',
      message: 'The test case will be removed from this question. This cannot be undone.',
      confirmLabel: 'Delete test case',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const updated = await assessmentService.deleteTestCase(templateId, sectionId, question.questionId, testCaseId);
      onTestCasesChanged(updated);
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const testCases = question?.codingProblem?.testCases || [];
  const visibleCases = testCases.filter(tc => !tc.hidden);
  const hiddenCases = testCases.filter(tc => tc.hidden);
  const solution = solutions[solutionLanguage] ?? (value.starterCode || {})[solutionLanguage] ?? '';

  const handleTestRun = async () => {
    if (!question || testing) return;
    setTesting(true);
    setTestRunError(null);
    try {
      const evaluation = await assessmentService.testRunCode(templateId, sectionId, question.questionId, { language: solutionLanguage, code: solution });
      setTestRun(prev => ({ evaluation, id: (prev?.id ?? 0) + 1 }));
    } catch (err) {
      setTestRun(null);
      setTestRunError(getErrorMessage(err));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4 border-t border-light pt-4">
      <div className="form-group">
        <label className="form-label">Problem Statement</label>
        <textarea className="form-textarea" rows={5} value={value.problemStatement} onChange={e => set('problemStatement', e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="form-group">
          <label className="form-label">Input Format</label>
          <textarea className="form-textarea" value={value.inputFormat} onChange={e => set('inputFormat', e.target.value)} />
        </div>
        <div className="form-group">
          <label className="form-label">Output Format</label>
          <textarea className="form-textarea" value={value.outputFormat} onChange={e => set('outputFormat', e.target.value)} />
        </div>
      </div>
      <div className="form-group">
        <label className="form-label">Constraints</label>
        <textarea className="form-textarea" value={value.constraints} onChange={e => set('constraints', e.target.value)} placeholder="1 <= n <= 10^5" />
      </div>
      <div className="form-group">
        <label className="form-label">Explanation (optional, shown with the problem)</label>
        <textarea className="form-textarea" value={value.explanation} onChange={e => set('explanation', e.target.value)} />
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="form-group">
          <label className="form-label">Execution Mode</label>
          <select className="form-select" value={value.executionMode} onChange={e => set('executionMode', e.target.value as any)}>
            <option value="STANDARD_INPUT">Standard Input/Output</option>
            <option value="FUNCTION_BASED">Function-based</option>
          </select>
          {value.executionMode === 'FUNCTION_BASED' && (
            <p className="form-hint mt-1">
              Code is always judged on standard input and output. Put the input parsing and printing in the starter code and leave the function for the candidate to write.
            </p>
          )}
        </div>
        <div className="form-group">
          <label className="form-label">Time Limit (ms)</label>
          <input type="number" className="form-input" value={value.timeLimitMs} onChange={e => set('timeLimitMs', Number(e.target.value))} />
        </div>
        <div className="form-group">
          <label className="form-label">Memory Limit (MB)</label>
          <input type="number" className="form-input" value={value.memoryLimitMb} onChange={e => set('memoryLimitMb', Number(e.target.value))} />
        </div>
      </div>

      <label className="form-checkbox-wrapper">
        <input type="checkbox" className="form-checkbox" checked={!!value.partialScoringEnabled} onChange={e => set('partialScoringEnabled', e.target.checked)} />
        <div className="text-sm font-medium">Award partial credit for passing some (not all) test cases</div>
      </label>

      <div className="form-group">
        <label className="form-label">Allowed Languages for this Question</label>
        <p className="form-hint mb-2">Leave empty to use the assessment's own allowed-language list (set in Settings).</p>
        <div className="flex flex-wrap gap-2">
          {LANGUAGES.map(lang => (
            <label key={lang} className={`badge ${(value.allowedLanguages || []).includes(lang) ? 'badge-primary' : 'badge-outline'}`} style={{ cursor: 'pointer', textTransform: 'capitalize' }}>
              <input type="checkbox" className="form-checkbox" style={{ marginRight: '0.375rem' }}
                     checked={(value.allowedLanguages || []).includes(lang)} onChange={() => toggleLanguage(lang)} />
              {lang}
            </label>
          ))}
        </div>
      </div>

      {(value.allowedLanguages || []).length > 0 && (
        <div className="form-group">
          <label className="form-label">Starter Code</label>
          <div className="space-y-2">
            {(value.allowedLanguages || []).map(lang => (
              <div key={lang}>
                <div className="text-xs font-semibold text-muted mb-1">{languageLabel(lang)}</div>
                <div className="code-editor-box">
                  <CodeEditor value={(value.starterCode || {})[lang] || ''} language={lang} onChange={code => setStarterCode(lang, code)}
                              height="auto" minHeight="5rem" ariaLabel={`${languageLabel(lang)} starter code`} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="border-t border-light pt-4">
        <h4 className="font-bold text-sm mb-2">Test Cases</h4>
        {!question ? (
          <div className="alert alert-info">Save this question first — test cases can only be added once the question exists.</div>
        ) : (
          <>
            <div className="mb-3">
              <div className="text-xs font-semibold text-muted mb-1 flex items-center gap-1"><Eye size={12} /> Sample (visible to candidates) — {visibleCases.length}</div>
              {visibleCases.map(tc => (
                <div key={tc.testCaseId} className="flex items-center gap-2 text-xs p-2 border border-light rounded-lg mb-1">
                  <code className="flex-1 truncate" title={`Input:\n${tc.input ?? ''}\n\nExpected output:\n${tc.expectedOutput ?? ''}`}>
                    in: {preview(tc.input)} → out: {preview(tc.expectedOutput)}
                  </code>
                  <span className="text-muted">{tc.marks} pt</span>
                  <button className="btn btn-ghost btn-icon btn-sm" onClick={() => handleDeleteTestCase(tc.testCaseId)}><Trash2 size={12} className="text-danger" /></button>
                </div>
              ))}
            </div>
            <div className="mb-3">
              <div className="text-xs font-semibold text-muted mb-1 flex items-center gap-1"><EyeOff size={12} /> Hidden (never shown to candidates) — {hiddenCases.length}</div>
              {hiddenCases.map(tc => (
                <div key={tc.testCaseId} className="flex items-center gap-2 text-xs p-2 border border-light rounded-lg mb-1">
                  <code className="flex-1 truncate" title={`Input:\n${tc.input ?? ''}\n\nExpected output:\n${tc.expectedOutput ?? ''}`}>
                    in: {preview(tc.input)} → out: {preview(tc.expectedOutput)}
                  </code>
                  <span className="text-muted">{tc.marks} pt</span>
                  <button className="btn btn-ghost btn-icon btn-sm" onClick={() => handleDeleteTestCase(tc.testCaseId)}><Trash2 size={12} className="text-danger" /></button>
                </div>
              ))}
            </div>

            {addingCase ? (
              <div className="border border-light rounded-lg p-3 space-y-2">
                <div className="text-xs font-semibold">{addingCase.hidden ? 'New hidden test case' : 'New sample test case'}</div>
                <textarea className="form-textarea" placeholder="Input" rows={2} value={draftInput} onChange={e => setDraftInput(e.target.value)} />
                <textarea className="form-textarea" placeholder="Expected output" rows={2} value={draftOutput} onChange={e => setDraftOutput(e.target.value)} />
                {!addingCase.hidden && (
                  <input className="form-input" placeholder="Explanation (optional)" value={draftExplanation} onChange={e => setDraftExplanation(e.target.value)} />
                )}
                <div className="flex items-center gap-2">
                  <label className="text-xs">Marks:</label>
                  <input type="number" className="form-input" style={{ width: '5rem' }} value={draftMarks} onChange={e => setDraftMarks(e.target.value)} />
                  <button className="btn btn-primary btn-sm" onClick={handleAddTestCase} disabled={busy}>Add</button>
                  <button className="btn btn-ghost btn-sm" onClick={resetDraft}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <button className="btn btn-outline btn-sm" onClick={() => setAddingCase({ hidden: false })}><Plus size={13} /> Add Sample Case</button>
                <button className="btn btn-outline btn-sm" onClick={() => setAddingCase({ hidden: true })}><Plus size={13} /> Add Hidden Case</button>
              </div>
            )}
          </>
        )}
      </div>

      {question && testCases.length > 0 && (
        <div className="border-t border-light pt-4 space-y-3">
          <div>
            <h4 className="font-bold text-sm flex items-center gap-2"><FlaskConical size={15} /> Test your solution</h4>
            <p className="form-hint">
              Runs your own solution against every test case, hidden ones included, exactly as a candidate's submission is judged,
              so you can check the expected outputs and the time and memory limits. Nothing is saved.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select className="form-select form-select-sm" value={solutionLanguage} aria-label="Solution language"
                    onChange={e => { setSolutionLanguage(e.target.value); setTestRun(null); setTestRunError(null); }}>
              {LANGUAGES.map(lang => <option key={lang} value={lang}>{languageLabel(lang)}</option>)}
            </select>
            <button className="btn btn-primary btn-sm" onClick={handleTestRun} disabled={testing || !solution.trim()}>
              {testing ? <span className="spinner spinner-sm" /> : <FlaskConical size={14} />} {testing ? 'Judging…' : 'Run against all test cases'}
            </button>
          </div>
          <div className="code-editor-box">
            <CodeEditor value={solution} language={solutionLanguage} onChange={code => setSolutions(prev => ({ ...prev, [solutionLanguage]: code }))}
                        onSubmit={handleTestRun} height="auto" minHeight="10rem" ariaLabel={`${languageLabel(solutionLanguage)} reference solution`} />
          </div>
          {testRunError && <div className="code-error-note" role="alert">{testRunError}</div>}
          {testRun && (
            <CodeRunResults
              key={testRun.id}
              mode="submit"
              verdict={testRun.evaluation.verdict}
              passedCount={testRun.evaluation.passedCount}
              totalCount={testRun.evaluation.totalCount}
              compileOutput={testRun.evaluation.compileOutput}
              results={testRun.evaluation.results ?? []}
              incomplete={!testRun.evaluation.complete}
            />
          )}
        </div>
      )}
      {confirmDialog}
    </div>
  );
};

export default CodingQuestionForm;
