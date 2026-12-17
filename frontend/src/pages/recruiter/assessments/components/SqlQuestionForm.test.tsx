import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SqlQuestionForm from './SqlQuestionForm';
import type { SqlProblemRequest } from '../../../../api/assessmentService';

const baseValue: SqlProblemRequest = {
  problemStatement: 'Find the top earner.',
  schemaScript: 'CREATE TABLE employees (...)',
  seedDataScript: 'INSERT INTO employees VALUES (...)',
  expectedResultQuery: 'SELECT * FROM employees ORDER BY salary DESC LIMIT 1',
  resultOrderMatters: false,
  timeLimitMs: 3000,
};

describe('SqlQuestionForm', () => {
  it('renders every field from the given value, including the recruiter-only reference query', () => {
    render(<SqlQuestionForm value={baseValue} onChange={vi.fn()} />);

    expect(screen.getByDisplayValue('Find the top earner.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('CREATE TABLE employees (...)')).toBeInTheDocument();
    expect(screen.getByDisplayValue('INSERT INTO employees VALUES (...)')).toBeInTheDocument();
    expect(screen.getByDisplayValue('SELECT * FROM employees ORDER BY salary DESC LIMIT 1')).toBeInTheDocument();
    expect(screen.getByText(/Reference Query \(recruiter-only/)).toBeInTheDocument();
  });

  it('editing one field merges into onChange rather than replacing the whole object', () => {
    const onChange = vi.fn();
    render(<SqlQuestionForm value={baseValue} onChange={onChange} />);

    fireEvent.change(screen.getByDisplayValue('Find the top earner.'), { target: { value: 'Find the top 3 earners.' } });

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, problemStatement: 'Find the top 3 earners.' });
  });

  it('toggling "row order matters" flips only that boolean', () => {
    const onChange = vi.fn();
    render(<SqlQuestionForm value={baseValue} onChange={onChange} />);

    fireEvent.click(screen.getByRole('checkbox'));

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, resultOrderMatters: true });
  });

  it('changing the timeout coerces the input to a number', () => {
    const onChange = vi.fn();
    render(<SqlQuestionForm value={baseValue} onChange={onChange} />);

    fireEvent.change(screen.getByDisplayValue('3000'), { target: { value: '5000' } });

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, timeLimitMs: 5000 });
  });
});
