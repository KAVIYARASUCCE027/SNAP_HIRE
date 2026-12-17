import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SettingsTab from './SettingsTab';
import { assessmentService } from '../../../../api/assessmentService';
import { ToastProvider } from '../../../../contexts/ToastContext';
import type { AssessmentTemplate } from '../../../../api/assessmentService';

vi.mock('../../../../api/assessmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../api/assessmentService')>();
  return { ...actual, assessmentService: { ...actual.assessmentService, update: vi.fn() } };
});

const template = (over: Partial<AssessmentTemplate> = {}): AssessmentTemplate => ({
  templateId: 'tmpl1', recruiterId: 'r1', title: 'Backend Round', description: 'Desc', instructions: 'Instr',
  jobId: 'job1', status: 'DRAFT', durationMinutes: 45, allowedLanguages: ['python'],
  randomizeQuestions: false, randomizeMcqOptions: false, defaultMaxAttempts: 2,
  totalMarks: 20, totalQuestionCount: 3, hasAssignments: false, locked: false,
  createdAt: '', updatedAt: '', sections: [],
  ...over,
});

const renderTab = (props: Partial<React.ComponentProps<typeof SettingsTab>> = {}) =>
  render(
    <ToastProvider>
      <SettingsTab template={template()} locked={false} onDirtyChange={vi.fn()} onUpdated={vi.fn()} {...props} />
    </ToastProvider>,
  );

describe('SettingsTab', () => {
  beforeEach(() => {
    vi.mocked(assessmentService.update).mockReset();
  });

  it('reflects the template\'s already-allowed languages as checked', () => {
    renderTab();

    expect(screen.getByRole('checkbox', { name: 'Python' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Java' })).not.toBeChecked();
  });

  it('toggling a language marks the tab dirty', () => {
    const onDirtyChange = vi.fn();
    renderTab({ onDirtyChange });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Java' }));

    expect(onDirtyChange).toHaveBeenCalledWith(true);
  });

  it('toggling randomize-questions marks the tab dirty', () => {
    const onDirtyChange = vi.fn();
    renderTab({ onDirtyChange });

    fireEvent.click(screen.getByRole('checkbox', { name: /Randomize question order/ }));

    expect(onDirtyChange).toHaveBeenCalledWith(true);
  });

  it('saving sends the full merged payload, preserving fields this tab does not own (title, description, job, duration)', async () => {
    const onUpdated = vi.fn();
    vi.mocked(assessmentService.update).mockResolvedValue(template());
    renderTab({ onUpdated });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Java' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Randomize MCQ option order/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }));

    await waitFor(() => expect(assessmentService.update).toHaveBeenCalledWith('tmpl1', {
      title: 'Backend Round', description: 'Desc', instructions: 'Instr', jobId: 'job1',
      durationMinutes: 45, defaultMaxAttempts: 2,
      allowedLanguages: ['python', 'java'], randomizeQuestions: false, randomizeMcqOptions: true,
    }));
    expect(onUpdated).toHaveBeenCalled();
  });

  it('locked: every control is disabled and there is no Save button', () => {
    renderTab({ locked: true });

    expect(screen.getByRole('checkbox', { name: 'Python' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Randomize question order/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save Settings' })).not.toBeInTheDocument();
  });
});
