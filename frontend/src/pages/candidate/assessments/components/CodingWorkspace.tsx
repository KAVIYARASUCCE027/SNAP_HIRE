import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Cpu, Play, RotateCcw, Send } from 'lucide-react';
import { assessmentAttemptService } from '../../../../api/assessmentAttemptService';
import type { CandidateAnswer, CodeRunResult, WorkspaceQuestion } from '../../../../api/assessmentAttemptService';
import { getErrorMessage } from '../../../../api/client';
import CodeEditor from '../../../../components/code/CodeEditor';
import CodeRunResults from '../../../../components/code/CodeRunResults';
import { VERDICT_LABEL, formatLimit, languageLabel, verdictTone } from '../../../../components/code/codeFormat';
import ConfirmDialog from '../../../../components/ui/ConfirmDialog';
import { formatTime } from '../../../../utils/format';

interface Props {
  attemptId: string;
  item: WorkspaceQuestion;
  answer?: CandidateAnswer;
  /** The latest "Submit" of this question, from the workspace or this session. */
  lastSubmission?: CodeRunResult;
  onChange: (patch: Partial<CandidateAnswer>, immediate: boolean) => void;
  onSubmitted: (result: CodeRunResult) => void;
  /** Run/submit answered 409: the attempt ended server-side (time up or terminated). */
  onAttemptEnded: () => void;
}

type ConsoleTab = 'cases' | 'result';
interface Outcome { kind: 'run' | 'submit'; result: CodeRunResult; id: number }

/**
 * A LeetCode-style coding question inside the proctored exam: the problem on the left; on the
 * right the editor, and a console with the sample cases (plus the candidate's own input) and the
 * results. "Run" checks the sample cases and stores nothing; "Submit" saves the code and judges it
 * against every case, hidden ones included. Whatever is in the editor when the assessment ends is
 * judged too, so a candidate who never presses Submit is still scored.
 */
const CodingWorkspace: React.FC<Props> = ({ attemptId, item, answer, lastSubmission, onChange, onSubmitted, onAttemptEnded }) => {
  const question = item.question;
  const coding = question.codingProblem!;
  const languages = coding.allowedLanguages ?? [];
  const language = answer?.language || languages[0] || '';
  const starter = coding.starterCode?.[language] ?? '';
  const code = answer?.code ?? starter;
  const samples = coding.sampleTestCases ?? [];

  const [tab, setTab] = useState<ConsoleTab>(lastSubmission ? 'result' : 'cases');
  const [selectedCase, setSelectedCase] = useState(0); // samples.length = the custom input
  const [customInput, setCustomInput] = useState(samples[0]?.input ?? '');
  const [busy, setBusy] = useState<'run' | 'submit' | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(lastSubmission ? { kind: 'submit', result: lastSubmission, id: 0 } : null);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  // The code the shown submission judged, to say when it no longer matches the editor.
  const [submittedCode, setSubmittedCode] = useState<{ code: string; language: string } | null>(
    lastSubmission?.current ? { code, language } : null);
  const busyRef = useRef(false);
  const runCount = useRef(0);

  // The language may be filled in for the first time (no answer yet): store it with the starter code.
  useEffect(() => {
    if (!answer?.language && language) onChange({ language, code }, false);
    // Only on mount: later changes go through the handlers below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const customSelected = selectedCase === samples.length;
  const includeCustom = customSelected && customInput.trim().length > 0;

  const execute = async (kind: 'run' | 'submit') => {
    if (busyRef.current || !language) return;
    if (!code.trim()) {
      setError('Write some code first.');
      setTab('result');
      return;
    }
    busyRef.current = true;
    setBusy(kind);
    setError(null);
    try {
      const result = kind === 'run'
        ? await assessmentAttemptService.runCode(attemptId, question.questionId, {
          language, code, customInput: includeCustom || samples.length === 0 ? customInput : undefined,
        })
        : await assessmentAttemptService.submitCode(attemptId, question.questionId, { language, code });
      runCount.current += 1;
      setOutcome({ kind, result, id: runCount.current });
      if (kind === 'submit') {
        setSubmittedCode({ code, language });
        onSubmitted(result);
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) onAttemptEnded();
      setError(getErrorMessage(err));
    } finally {
      busyRef.current = false;
      setBusy(null);
      setTab('result');
    }
  };

  const changeLanguage = (next: string) => {
    // Switching swaps in that language's starter code unless the candidate has written something.
    const untouched = !answer?.code || answer.code === starter;
    onChange(untouched ? { language: next, code: coding.starterCode?.[next] ?? '' } : { language: next }, true);
  };

  const submissionStale = outcome?.kind === 'submit' && submittedCode !== null
    && (submittedCode.code !== code || submittedCode.language !== language);
  const latest = outcome?.kind === 'submit' ? outcome.result : lastSubmission;

  return (
    <div className="px-coding">
      <section className="px-coding-problem" aria-label="Problem">
        {coding.problemStatement && <p className="whitespace-pre-line leading-relaxed">{coding.problemStatement}</p>}
        {coding.inputFormat && <div><div className="px-coding-heading">Input format</div><p className="whitespace-pre-line">{coding.inputFormat}</p></div>}
        {coding.outputFormat && <div><div className="px-coding-heading">Output format</div><p className="whitespace-pre-line">{coding.outputFormat}</p></div>}
        {coding.constraints && <div><div className="px-coding-heading">Constraints</div><p className="whitespace-pre-line">{coding.constraints}</p></div>}
        {[...(coding.examples ?? []).map((ex, i) => ({ key: `ex-${i}`, input: ex.input, output: ex.output, explanation: ex.explanation })),
          ...samples.map(tc => ({ key: tc.testCaseId, input: tc.input, output: tc.expectedOutput, explanation: tc.explanation }))]
          .map((ex, i) => (
            <div key={ex.key}>
              <div className="px-coding-heading">Example {i + 1}</div>
              <pre className="px-pre">{`Input:\n${ex.input ?? ''}\n\nOutput:\n${ex.output ?? ''}`}</pre>
              {ex.explanation && <p className="text-xs text-muted mt-1">{ex.explanation}</p>}
            </div>
          ))}
        <div className="px-coding-limits">
          <span><Clock size={13} /> Time limit {formatLimit(coding.timeLimitMs)}</span>
          <span><Cpu size={13} /> Memory {coding.memoryLimitMb ?? 256} MB</span>
        </div>
        <p className="text-xs text-muted">
          Read the input from standard input and print the answer to standard output. Java, Python and JavaScript get extra time for their runtime to start.
        </p>
      </section>

      <section className="px-coding-editor" aria-label="Code editor">
        <div className="px-coding-toolbar">
          {languages.length > 1 ? (
            <select className="form-select form-select-sm" value={language} aria-label="Programming language" onChange={e => changeLanguage(e.target.value)}>
              {languages.map(l => <option key={l} value={l}>{languageLabel(l)}</option>)}
            </select>
          ) : (
            <span className="chip">{languageLabel(language) || 'No language allowed'}</span>
          )}
          {latest && (
            <span className={`px-coding-last ${verdictTone(latest.verdict)}`} title={latest.evaluatedAt ? `Submitted at ${formatTime(latest.evaluatedAt)}` : undefined}>
              {latest.verdict === 'ACCEPTED' && <CheckCircle2 size={13} />}
              Last submission: {latest.complete && latest.verdict ? `${VERDICT_LABEL[latest.verdict]} · ${latest.passedCount}/${latest.totalCount}` : 'not judged yet'}
              {submissionStale && <span className="text-muted"> · code changed since</span>}
            </span>
          )}
          <button type="button" className="btn btn-ghost btn-xs ml-auto" onClick={() => setConfirmReset(true)} disabled={!starter && !code}>
            <RotateCcw size={13} /> Reset
          </button>
        </div>

        <div className="px-coding-editor-frame">
          <CodeEditor
            value={code}
            language={language}
            onChange={value => onChange({ code: value, language }, false)}
            onRun={() => execute('run')}
            onSubmit={() => execute('submit')}
            blockClipboard
            ariaLabel={`${languageLabel(language)} solution`}
          />
        </div>

        <div className="px-console">
          <div className="px-console-bar">
            <div className="px-console-tabs" role="tablist" aria-label="Console">
              <button type="button" role="tab" aria-selected={tab === 'cases'} className={tab === 'cases' ? 'active' : ''} onClick={() => setTab('cases')}>Testcase</button>
              <button type="button" role="tab" aria-selected={tab === 'result'} className={tab === 'result' ? 'active' : ''} onClick={() => setTab('result')}>Test result</button>
            </div>
            <div className="px-console-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => execute('run')} disabled={busy !== null} title="Run the sample cases (Ctrl + ')">
                {busy === 'run' ? <span className="spinner spinner-sm" /> : <Play size={14} />} Run
              </button>
              <button type="button" className="btn btn-success btn-sm" onClick={() => execute('submit')} disabled={busy !== null} title="Judge against every test case (Ctrl + Enter)">
                {busy === 'submit' ? <span className="spinner spinner-sm" /> : <Send size={14} />} Submit
              </button>
            </div>
          </div>

          <div className="px-console-body">
            {tab === 'cases' ? (
              <div className="space-y-3">
                <div className="code-cases" role="tablist" aria-label="Sample cases">
                  {samples.map((tc, i) => (
                    <button key={tc.testCaseId} type="button" role="tab" aria-selected={selectedCase === i}
                      className={`code-case ${selectedCase === i ? 'selected' : ''}`} onClick={() => setSelectedCase(i)}>
                      Case {i + 1}
                    </button>
                  ))}
                  <button type="button" role="tab" aria-selected={customSelected}
                    className={`code-case custom ${customSelected ? 'selected' : ''}`} onClick={() => setSelectedCase(samples.length)}>
                    Custom input
                  </button>
                </div>
                {customSelected ? (
                  <div>
                    <div className="code-block-label">Your input (runs alongside the sample cases)</div>
                    <textarea className="code-output code-input" rows={4} spellCheck={false} value={customInput}
                      onChange={e => setCustomInput(e.target.value)} aria-label="Custom input" />
                  </div>
                ) : samples[selectedCase] ? (
                  <div className="space-y-2">
                    <div><div className="code-block-label">Input</div><pre className="code-output">{samples[selectedCase].input || ' '}</pre></div>
                    <div><div className="code-block-label">Expected output</div><pre className="code-output">{samples[selectedCase].expectedOutput || ' '}</pre></div>
                  </div>
                ) : null}
              </div>
            ) : error ? (
              <div className="code-error-note" role="alert">{error}</div>
            ) : busy ? (
              <div className="text-sm text-muted flex items-center gap-2"><span className="spinner spinner-sm" /> {busy === 'submit' ? 'Judging against every test case…' : 'Running the sample cases…'}</div>
            ) : outcome ? (
              <CodeRunResults
                key={outcome.id}
                mode={outcome.kind}
                verdict={outcome.result.verdict}
                passedCount={outcome.result.passedCount}
                totalCount={outcome.result.totalCount}
                compileOutput={outcome.result.compileOutput}
                results={outcome.result.results ?? []}
                customResult={outcome.result.customResult}
                incomplete={outcome.kind === 'submit' && !outcome.result.complete}
              />
            ) : (
              <p className="text-sm text-muted">Run your code to see the results here. Submitting judges it against every test case, including hidden ones.</p>
            )}
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={confirmReset}
        title="Reset your code?"
        message={`This replaces your ${languageLabel(language)} code with the starter code.`}
        confirmLabel="Reset"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          onChange({ code: starter, language }, true);
        }}
      />
    </div>
  );
};

export default CodingWorkspace;
