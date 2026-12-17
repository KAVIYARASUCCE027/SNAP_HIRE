import React, { useState } from 'react';
import { CheckCircle2, EyeOff, XCircle } from 'lucide-react';
import type { CodeVerdict, TestCaseRunResult } from '../../api/assessmentAttemptService';
import { VERDICT_LABEL, formatMemory, formatRuntime, verdictTone } from './codeFormat';
import '../../styles/code.css';

interface Props {
  verdict?: CodeVerdict;
  passedCount: number;
  totalCount: number;
  compileOutput?: string;
  results: TestCaseRunResult[];
  /** "Run" only: the candidate's own input. */
  customResult?: TestCaseRunResult;
  /** run: the sample cases; submit: every case. */
  mode: 'run' | 'submit';
  /** The judge couldn't finish (runner unavailable). */
  incomplete?: boolean;
}

const Block: React.FC<{ label: string; text?: string; tone?: 'error' }> = ({ label, text, tone }) => (
  <div>
    <div className="code-block-label">{label}</div>
    <pre className={`code-output ${tone === 'error' ? 'error' : ''}`}>{text && text.length > 0 ? text : ' '}</pre>
  </div>
);

/**
 * A run's outcome the way LeetCode shows it: the verdict, how many cases passed, a chip per case,
 * and the selected case's input, output, expected output and errors. A hidden case a candidate may
 * not see arrives without input or output, and says so instead of showing empty boxes.
 */
const CodeRunResults: React.FC<Props> = ({ verdict, passedCount, totalCount, compileOutput, results, customResult, mode, incomplete }) => {
  const [selected, setSelected] = useState(0);
  const tone = verdictTone(verdict);
  const slowest = Math.max(0, ...results.map(r => r.timeMs ?? 0), customResult?.timeMs ?? 0);
  const entries = [...results.map((r, i) => ({ result: r, key: r.testCaseId ?? `case-${i}` })),
    ...(customResult ? [{ result: customResult, key: 'custom' }] : [])];
  const current = entries[Math.min(selected, entries.length - 1)]?.result;

  let sampleNo = 0;
  let hiddenNo = 0;
  const labels = entries.map(({ result }) => {
    if (result === customResult) return 'Custom';
    if (result.hidden) return `Hidden ${++hiddenNo}`;
    return `Case ${++sampleNo}`;
  });

  if (incomplete) {
    return (
      <div className="code-result">
        <div className="code-verdict muted">Not judged yet</div>
        <p className="text-sm text-muted">The code runner couldn't finish judging this code. It will be judged again when the assessment ends.</p>
      </div>
    );
  }

  return (
    <div className="code-result">
      <div className="code-verdict-row">
        {verdict && <div className={`code-verdict ${tone}`}>{VERDICT_LABEL[verdict]}</div>}
        {results.length > 0 && (
          <span className="text-sm text-muted">
            {passedCount} / {totalCount} {mode === 'submit' ? 'test cases' : 'sample cases'} passed
          </span>
        )}
        {slowest > 0 && !compileOutput && <span className="text-xs text-muted">Slowest: {formatRuntime(slowest)}</span>}
      </div>

      {compileOutput ? (
        <Block label="Compiler output" text={compileOutput} tone="error" />
      ) : (
        <>
          <div className="code-cases" role="tablist" aria-label="Test cases">
            {entries.map(({ result, key }, i) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={i === selected}
                className={`code-case ${result === customResult ? 'custom' : result.passed ? 'pass' : 'fail'} ${i === selected ? 'selected' : ''}`}
                onClick={() => setSelected(i)}
              >
                {result === customResult ? null : result.passed ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                {labels[i]}
              </button>
            ))}
          </div>

          {current && (current.hidden && current.input == null ? (
            <div className="code-hidden-case">
              <EyeOff size={16} className="shrink-0" />
              <div>
                <div className="font-semibold text-sm">{VERDICT_LABEL[current.verdict]}{current.timeMs != null ? ` · ${formatRuntime(current.timeMs)}` : ''}</div>
                <div className="text-xs text-muted">Hidden test cases are judged without showing their input or expected output.</div>
              </div>
            </div>
          ) : (
            <div className="code-case-detail">
              {current !== customResult && current.verdict !== 'ACCEPTED' && (
                <div className={`code-case-verdict ${verdictTone(current.verdict)}`}>{VERDICT_LABEL[current.verdict]}</div>
              )}
              <Block label="Input" text={current.input} />
              <Block label={current === customResult ? 'Output' : 'Your output'} text={current.actualOutput} />
              {current !== customResult && <Block label="Expected" text={current.expectedOutput} />}
              {current.errorOutput && <Block label="Error" text={current.errorOutput} tone="error" />}
              <div className="text-xs text-muted">
                Runtime {formatRuntime(current.timeMs)} · Memory {formatMemory(current.memoryKb)}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
};

export default CodeRunResults;
