import React, { useState } from 'react';
import { Plus, ChevronDown, ChevronUp, ArrowUp, ArrowDown, Edit, Trash2 } from 'lucide-react';
import { assessmentService } from '../../../../api/assessmentService';
import type { AssessmentTemplate, AssessmentSection, AssessmentQuestion } from '../../../../api/assessmentService';
import { useToast } from '../../../../contexts/ToastContext';
import { getErrorMessage } from '../../../../api/client';
import QuestionEditor from './QuestionEditor';
import { useConfirm } from '../../../../hooks/useConfirm';

const TYPE_LABELS: Record<string, string> = {
  CODING: 'Coding', SINGLE_CHOICE: 'Single Choice', MULTIPLE_SELECT: 'Multiple Select',
  SQL: 'SQL', DEBUGGING: 'Debugging', DESCRIPTIVE: 'Descriptive',
};

interface Props {
  template: AssessmentTemplate;
  locked: boolean;
  onChange: (updated: AssessmentTemplate) => void;
}

/**
 * Every mutation here (add/rename/delete/reorder section, add/edit/delete/reorder question) calls
 * its own dedicated backend endpoint immediately and re-renders from the response — there is no
 * local-only ordering or content state that could drift from what's actually persisted. Reordering
 * specifically always goes through assessmentService.reorderSections/reorderQuestions (never just
 * re-sorting the array in React state), per the project's own instruction not to fake ordering
 * client-side.
 */
const SectionsTab: React.FC<Props> = ({ template, locked, onChange }) => {
  const { error, success } = useToast();
  const [askConfirm, confirmDialog] = useConfirm();
  const [expanded, setExpanded] = useState<Set<string>>(new Set(template.sections.map(s => s.sectionId)));
  const [addingSection, setAddingSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [renamingSectionId, setRenamingSectionId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [editingQuestion, setEditingQuestion] = useState<{ sectionId: string; question: AssessmentQuestion | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleExpanded = (sectionId: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(sectionId)) {
        next.delete(sectionId);
      } else {
        next.add(sectionId);
      }
      return next;
    });
  };

  const handleAddSection = async () => {
    if (!newSectionTitle.trim()) return;
    setBusy(true);
    try {
      const updated = await assessmentService.addSection(template.templateId, { title: newSectionTitle.trim() });
      onChange(updated);
      const added = updated.sections[updated.sections.length - 1];
      setExpanded(prev => new Set(prev).add(added.sectionId));
      setNewSectionTitle('');
      setAddingSection(false);
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRenameSection = async (sectionId: string) => {
    if (!renameValue.trim()) return;
    setBusy(true);
    try {
      const section = template.sections.find(s => s.sectionId === sectionId);
      const updated = await assessmentService.updateSection(template.templateId, sectionId, {
        title: renameValue.trim(), description: section?.description,
      });
      onChange(updated);
      setRenamingSectionId(null);
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSection = async (section: AssessmentSection) => {
    const questionCount = section.questions.length;
    const confirmed = await askConfirm({
      title: 'Delete this section?',
      message: `Delete section "${section.title}"? This also deletes its ${questionCount} ${questionCount === 1 ? 'question' : 'questions'}. This cannot be undone.`,
      confirmLabel: 'Delete section',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const updated = await assessmentService.deleteSection(template.templateId, section.sectionId);
      onChange(updated);
      success('Section deleted.');
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const moveSection = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= template.sections.length) return;
    const ids = template.sections.map(s => s.sectionId);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setBusy(true);
    try {
      const updated = await assessmentService.reorderSections(template.templateId, { orderedIds: ids });
      onChange(updated);
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const moveQuestion = async (section: AssessmentSection, index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= section.questions.length) return;
    const ids = section.questions.map(q => q.questionId);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setBusy(true);
    try {
      const updated = await assessmentService.reorderQuestions(template.templateId, section.sectionId, { orderedIds: ids });
      onChange(updated);
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteQuestion = async (sectionId: string, question: AssessmentQuestion) => {
    const confirmed = await askConfirm({
      title: 'Delete this question?',
      message: `Delete question "${question.title}"? This cannot be undone.`,
      confirmLabel: 'Delete question',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const updated = await assessmentService.deleteQuestion(template.templateId, sectionId, question.questionId);
      onChange(updated);
      success('Question deleted.');
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (editingQuestion) {
    return (
      <QuestionEditor
        templateId={template.templateId}
        sectionId={editingQuestion.sectionId}
        question={editingQuestion.question}
        onTemplateSync={onChange}
        onDone={() => setEditingQuestion(null)}
      />
    );
  }

  return (
    <div className="space-y-4">
      {template.sections.length === 0 && !addingSection && (
        <div className="empty-state py-8">
          <div className="empty-state-title">No sections yet</div>
          <div className="empty-state-text">Add a section to start adding questions — e.g. "MCQ Round" or "Coding Round".</div>
        </div>
      )}

      {template.sections.map((section, index) => (
        <div key={section.sectionId} className="border border-light rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 p-3 bg-muted">
            {!locked && (
              <div className="flex flex-col">
                <button className="btn btn-ghost btn-icon" style={{ width: '1.5rem', height: '1.25rem' }} disabled={index === 0 || busy} onClick={() => moveSection(index, -1)}><ArrowUp size={12} /></button>
                <button className="btn btn-ghost btn-icon" style={{ width: '1.5rem', height: '1.25rem' }} disabled={index === template.sections.length - 1 || busy} onClick={() => moveSection(index, 1)}><ArrowDown size={12} /></button>
              </div>
            )}
            <button className="btn btn-ghost btn-icon btn-sm" onClick={() => toggleExpanded(section.sectionId)}>
              {expanded.has(section.sectionId) ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {renamingSectionId === section.sectionId ? (
              <div className="flex items-center gap-2 flex-1">
                <input className="form-input" style={{ maxWidth: '20rem' }} value={renameValue} onChange={e => setRenameValue(e.target.value)} autoFocus />
                <button className="btn btn-primary btn-sm" onClick={() => handleRenameSection(section.sectionId)}>Save</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setRenamingSectionId(null)}>Cancel</button>
              </div>
            ) : (
              <div className="flex-1">
                <span className="font-bold text-primary">{section.title}</span>
                <span className="text-xs text-muted ml-2">{section.questions.length} question(s)</span>
              </div>
            )}
            {!locked && renamingSectionId !== section.sectionId && (
              <div className="flex items-center gap-1">
                <button className="btn btn-ghost btn-icon btn-sm" onClick={() => { setRenamingSectionId(section.sectionId); setRenameValue(section.title); }}><Edit size={14} /></button>
                <button className="btn btn-ghost btn-icon btn-sm" onClick={() => handleDeleteSection(section)}><Trash2 size={14} className="text-danger" /></button>
              </div>
            )}
          </div>

          {expanded.has(section.sectionId) && (
            <div className="p-3 space-y-2">
              {section.questions.map((q, qIndex) => (
                <div key={q.questionId} className="flex items-center gap-2 p-2.5 border border-light rounded-lg">
                  {!locked && (
                    <div className="flex flex-col">
                      <button className="btn btn-ghost btn-icon" style={{ width: '1.25rem', height: '1rem' }} disabled={qIndex === 0 || busy} onClick={() => moveQuestion(section, qIndex, -1)}><ArrowUp size={10} /></button>
                      <button className="btn btn-ghost btn-icon" style={{ width: '1.25rem', height: '1rem' }} disabled={qIndex === section.questions.length - 1 || busy} onClick={() => moveQuestion(section, qIndex, 1)}><ArrowDown size={10} /></button>
                    </div>
                  )}
                  <span className="badge badge-secondary">{TYPE_LABELS[q.type]}</span>
                  <span className="flex-1 text-sm font-medium">{q.title}</span>
                  <span className="text-xs text-muted">{q.marks} marks{q.negativeMarks ? ` · −${q.negativeMarks}` : ''}</span>
                  <button className="btn btn-ghost btn-sm" onClick={() => setEditingQuestion({ sectionId: section.sectionId, question: q })}>
                    {locked ? 'View' : 'Edit'}
                  </button>
                  {!locked && (
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => handleDeleteQuestion(section.sectionId, q)}><Trash2 size={14} className="text-danger" /></button>
                  )}
                </div>
              ))}
              {!locked && (
                <button className="btn btn-outline btn-sm mt-2" onClick={() => setEditingQuestion({ sectionId: section.sectionId, question: null })}>
                  <Plus size={14} /> Add Question
                </button>
              )}
            </div>
          )}
        </div>
      ))}

      {!locked && (
        addingSection ? (
          <div className="flex items-center gap-2">
            <input className="form-input" placeholder="Section title, e.g. Coding Round" value={newSectionTitle}
                   onChange={e => setNewSectionTitle(e.target.value)} autoFocus
                   onKeyDown={e => { if (e.key === 'Enter') handleAddSection(); }} />
            <button className="btn btn-primary btn-sm" onClick={handleAddSection} disabled={busy}>Add</button>
            <button className="btn btn-ghost btn-sm" onClick={() => { setAddingSection(false); setNewSectionTitle(''); }}>Cancel</button>
          </div>
        ) : (
          <button className="btn btn-outline" onClick={() => setAddingSection(true)}>
            <Plus size={16} /> Add Section
          </button>
        )
      )}
      {confirmDialog}
    </div>
  );
};

export default SectionsTab;
