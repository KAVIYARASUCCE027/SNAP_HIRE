import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import McqQuestionForm from './McqQuestionForm';
import type { QuestionOptionRequest } from '../../../../api/assessmentService';

const options: QuestionOptionRequest[] = [
  { optionId: 'o1', text: 'Wrong', correct: false },
  { optionId: 'o2', text: 'Right', correct: false },
  { optionId: 'o3', text: 'Also wrong', correct: false },
];

describe('McqQuestionForm', () => {
  it('renders one input per option', () => {
    render(<McqQuestionForm type="SINGLE_CHOICE" options={options} onChange={vi.fn()} />);

    expect(screen.getByDisplayValue('Wrong')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Right')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Also wrong')).toBeInTheDocument();
  });

  it('SINGLE_CHOICE: selecting one option as correct clears correctness from every other option (radio semantics)', () => {
    const onChange = vi.fn();
    const someAlreadyCorrect: QuestionOptionRequest[] = [
      { optionId: 'o1', text: 'A', correct: true },
      { optionId: 'o2', text: 'B', correct: false },
    ];
    render(<McqQuestionForm type="SINGLE_CHOICE" options={someAlreadyCorrect} onChange={onChange} />);

    fireEvent.click(screen.getAllByRole('radio')[1]);

    expect(onChange).toHaveBeenCalledWith([
      { optionId: 'o1', text: 'A', correct: false },
      { optionId: 'o2', text: 'B', correct: true },
    ]);
  });

  it('MULTIPLE_SELECT: toggling one option as correct leaves the others untouched (checkbox semantics)', () => {
    const onChange = vi.fn();
    const someAlreadyCorrect: QuestionOptionRequest[] = [
      { optionId: 'o1', text: 'A', correct: true },
      { optionId: 'o2', text: 'B', correct: false },
    ];
    render(<McqQuestionForm type="MULTIPLE_SELECT" options={someAlreadyCorrect} onChange={onChange} />);

    fireEvent.click(screen.getAllByRole('checkbox')[1]);

    expect(onChange).toHaveBeenCalledWith([
      { optionId: 'o1', text: 'A', correct: true },
      { optionId: 'o2', text: 'B', correct: true },
    ]);
  });

  it('editing option text updates only that option', () => {
    const onChange = vi.fn();
    render(<McqQuestionForm type="SINGLE_CHOICE" options={options} onChange={onChange} />);

    fireEvent.change(screen.getByDisplayValue('Right'), { target: { value: 'Correct answer' } });

    expect(onChange).toHaveBeenCalledWith([
      options[0],
      { ...options[1], text: 'Correct answer' },
      options[2],
    ]);
  });

  it('adds a new blank, incorrect option', () => {
    const onChange = vi.fn();
    render(<McqQuestionForm type="SINGLE_CHOICE" options={options} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: /Add Option/ }));

    expect(onChange).toHaveBeenCalledWith([...options, { text: '', correct: false }]);
  });

  it('removes an option when there are more than two (never lets an MCQ drop below two options)', () => {
    const onChange = vi.fn();
    render(<McqQuestionForm type="SINGLE_CHOICE" options={options} onChange={onChange} />);

    const deleteButtons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-trash2'));
    fireEvent.click(deleteButtons[0]);

    expect(onChange).toHaveBeenCalledWith([options[1], options[2]]);
  });

  it('does not offer a delete button once only two options remain', () => {
    render(<McqQuestionForm type="SINGLE_CHOICE" options={options.slice(0, 2)} onChange={vi.fn()} />);

    const deleteButtons = screen.queryAllByRole('button').filter(b => b.querySelector('svg.lucide-trash2'));
    expect(deleteButtons).toHaveLength(0);
  });

  it('warns when no option is marked correct yet', () => {
    render(<McqQuestionForm type="SINGLE_CHOICE" options={options} onChange={vi.fn()} />);

    expect(screen.getByText(/Mark at least one option correct/)).toBeInTheDocument();
  });

  it('warns specifically for single-choice when more than one option is marked correct', () => {
    const twoCorrect: QuestionOptionRequest[] = [
      { optionId: 'o1', text: 'A', correct: true },
      { optionId: 'o2', text: 'B', correct: true },
    ];
    render(<McqQuestionForm type="SINGLE_CHOICE" options={twoCorrect} onChange={vi.fn()} />);

    expect(screen.getByText(/need exactly one correct option/)).toBeInTheDocument();
  });
});
