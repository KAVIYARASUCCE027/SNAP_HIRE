import type { CodeVerdict } from '../../api/assessmentAttemptService';

/** How a verdict reads, LeetCode-style. */
export const VERDICT_LABEL: Record<CodeVerdict, string> = {
  ACCEPTED: 'Accepted',
  WRONG_ANSWER: 'Wrong Answer',
  TIME_LIMIT_EXCEEDED: 'Time Limit Exceeded',
  MEMORY_LIMIT_EXCEEDED: 'Memory Limit Exceeded',
  OUTPUT_LIMIT_EXCEEDED: 'Output Limit Exceeded',
  RUNTIME_ERROR: 'Runtime Error',
  COMPILATION_ERROR: 'Compilation Error',
  INTERNAL_ERROR: 'Judge Error',
};

export type VerdictTone = 'success' | 'danger' | 'muted';

/** INTERNAL_ERROR is the sandbox's fault, not the code's, so it isn't shown as a failure. */
export const verdictTone = (verdict?: CodeVerdict): VerdictTone =>
  verdict === 'ACCEPTED' ? 'success' : verdict === 'INTERNAL_ERROR' || !verdict ? 'muted' : 'danger';

export const LANGUAGE_LABEL: Record<string, string> = {
  python: 'Python 3',
  java: 'Java',
  cpp: 'C++',
  javascript: 'JavaScript',
};

export const languageLabel = (id?: string): string => (id ? LANGUAGE_LABEL[id] ?? id : '');

export const formatRuntime = (ms?: number): string => {
  if (ms == null) return '—';
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
};

export const formatMemory = (kb?: number): string => {
  if (kb == null) return '—';
  return kb < 1024 ? `${kb} KB` : `${(kb / 1024).toFixed(1)} MB`;
};

/** "2 s" / "1.5 s" / "800 ms" for a time limit. */
export const formatLimit = (ms?: number): string => {
  if (!ms) return '2 s';
  return ms >= 1000 ? `${Number((ms / 1000).toFixed(2))} s` : `${ms} ms`;
};
