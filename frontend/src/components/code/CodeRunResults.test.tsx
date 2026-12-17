import '@testing-library/jest-dom/vitest';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CodeRunResults from './CodeRunResults';

describe('CodeRunResults', () => {
  it('shows the compiler output instead of cases when the code did not compile', () => {
    render(<CodeRunResults mode="submit" verdict="COMPILATION_ERROR" passedCount={0} totalCount={3}
      compileOutput="main.cpp:1:20: error: 'x' was not declared in this scope"
      results={[{ hidden: false, verdict: 'COMPILATION_ERROR', passed: false, weight: 1 }]} />);

    expect(screen.getByText('Compilation Error')).toBeInTheDocument();
    expect(screen.getByText(/'x' was not declared/)).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('shows a recruiter the full details of a hidden case', () => {
    render(<CodeRunResults mode="submit" verdict="WRONG_ANSWER" passedCount={0} totalCount={1}
      results={[{ testCaseId: 'h-1', hidden: true, verdict: 'WRONG_ANSWER', passed: false, input: '-1 1', expectedOutput: '0', actualOutput: '2', weight: 1 }]} />);

    fireEvent.click(screen.getByRole('tab', { name: /hidden 1/i }));

    expect(screen.getByText('-1 1')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('says when the judge could not finish rather than showing a failure', () => {
    render(<CodeRunResults mode="submit" passedCount={0} totalCount={0} results={[]} incomplete />);

    expect(screen.getByText('Not judged yet')).toBeInTheDocument();
  });
});
