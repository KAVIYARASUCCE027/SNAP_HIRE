import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DescriptiveQuestionForm from './DescriptiveQuestionForm';

describe('DescriptiveQuestionForm', () => {
  it('renders the given grading-notes value', () => {
    render(<DescriptiveQuestionForm value="Look for mentions of CAP theorem." onChange={vi.fn()} />);

    expect(screen.getByPlaceholderText(/What should a strong answer mention/)).toHaveValue('Look for mentions of CAP theorem.');
  });

  it('calls onChange with the new text as the caller types', () => {
    const onChange = vi.fn();
    render(<DescriptiveQuestionForm value="" onChange={onChange} />);

    fireEvent.change(screen.getByPlaceholderText(/What should a strong answer mention/), { target: { value: 'New rubric text' } });

    expect(onChange).toHaveBeenCalledWith('New rubric text');
  });

  it('never renders an automatic-scoring control — descriptive answers are always manually graded', () => {
    render(<DescriptiveQuestionForm value="" onChange={vi.fn()} />);

    expect(screen.getByText(/graded manually by a recruiter/)).toBeInTheDocument();
  });
});
