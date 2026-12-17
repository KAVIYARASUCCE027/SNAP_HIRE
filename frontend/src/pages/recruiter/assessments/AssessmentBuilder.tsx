import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ClipboardList, Lock, ArrowLeft, Eye, Copy } from 'lucide-react';
import { assessmentService, parsePublishError } from '../../../api/assessmentService';
import type { AssessmentTemplate } from '../../../api/assessmentService';
import { useToast } from '../../../contexts/ToastContext';
import { useConfirm } from '../../../hooks/useConfirm';
import { getErrorMessage } from '../../../api/client';
import BasicDetailsTab from './components/BasicDetailsTab';
import SectionsTab from './components/SectionsTab';
import SettingsTab from './components/SettingsTab';
import PublishTab from './components/PublishTab';

type TabKey = 'basic' | 'sections' | 'settings' | 'publish';
const TABS: { key: TabKey; label: string }[] = [
  { key: 'basic', label: '1. Basic Details' },
  { key: 'sections', label: '2. Sections & Questions' },
  { key: 'settings', label: '3. Assessment Settings' },
  { key: 'publish', label: '4. Preview & Publish' },
];

/**
 * One page backs both /recruiter/assessments/new and /recruiter/assessments/:templateId/edit.
 * Sections/questions/test-cases save INSTANTLY per action (each maps to its own backend
 * endpoint — see assessmentService) — there's no "unsaved" state for those, by design, matching
 * the granular REST API Phase 3 built. Only Basic Details and Settings are "edit, then click
 * Save" forms with real dirty-state to track; this component's `dirty` flag covers exactly those
 * two tabs, not the whole page.
 */
const AssessmentBuilder: React.FC = () => {
  const { templateId } = useParams<{ templateId: string }>();
  const navigate = useNavigate();
  const { success, error } = useToast();
  const [askConfirm, confirmDialog] = useConfirm();

  const [template, setTemplate] = useState<AssessmentTemplate | null>(null);
  const [loading, setLoading] = useState(!!templateId);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('basic');
  const [dirty, setDirty] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishErrors, setPublishErrors] = useState<string[] | null>(null);

  const isNew = !templateId;
  const locked = template?.locked ?? false;

  const fetchTemplate = useCallback(async (id: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const t = await assessmentService.get(id);
      setTemplate(t);
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (templateId) fetchTemplate(templateId);
  }, [templateId, fetchTemplate]);

  // Warn on browser close/refresh with unsaved Basic Details/Settings edits — this cannot
  // intercept in-app navigation (that's handled by confirmNavigation below), only the browser's
  // own tab-close/reload/URL-bar-navigation prompt.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const confirmNavigation = async (): Promise<boolean> => {
    if (!dirty) return true;
    return askConfirm({
      title: 'Leave without saving?',
      message: 'You have unsaved changes on this tab. Leave without saving?',
      confirmLabel: 'Leave without saving',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    });
  };

  const handleTabChange = async (tab: TabKey) => {
    if (tab === activeTab) return;
    if (!(await confirmNavigation())) return;
    setDirty(false);
    setActiveTab(tab);
  };

  const handleBackToList = async () => {
    if (!(await confirmNavigation())) return;
    navigate('/recruiter/assessments');
  };

  /** Called by BasicDetailsTab on first save when creating a brand-new template — everything
   * else (sections, settings, publish) requires a real templateId to exist first. */
  const handleCreated = (created: AssessmentTemplate) => {
    setDirty(false);
    success('Assessment created as a draft.');
    navigate(`/recruiter/assessments/${created.templateId}/edit`, { replace: true });
  };

  const handleUpdated = (updated: AssessmentTemplate, message?: string) => {
    setTemplate(updated);
    setDirty(false);
    if (message) success(message);
  };

  const handlePublish = async () => {
    if (!template) return;
    setPublishErrors(null);
    setPublishing(true);
    try {
      const published = await assessmentService.publish(template.templateId);
      setTemplate(published);
      success('Assessment published — it can now be assigned to shortlisted candidates.');
    } catch (err) {
      const validation = parsePublishError(err);
      if (validation) {
        setPublishErrors(validation.items);
      } else {
        error(getErrorMessage(err));
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleClone = async () => {
    if (!template) return;
    try {
      const clone = await assessmentService.clone(template.templateId);
      success('Cloned as a new, fully-editable draft.');
      navigate(`/recruiter/assessments/${clone.templateId}/edit`);
    } catch (err) {
      error(getErrorMessage(err));
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="skeleton h-10 w-1/3 rounded-lg"></div>
        <div className="skeleton h-64 rounded-xl"></div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-5xl mx-auto">
        <div className="empty-state card p-12">
          <ClipboardList className="empty-state-icon" />
          <div className="empty-state-title">Couldn't load this assessment</div>
          <div className="empty-state-text">{loadError}</div>
          <button className="btn btn-outline mt-2" onClick={() => navigate('/recruiter/assessments')}>Back to Assessments</button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <button className="btn btn-ghost btn-sm btn-icon" onClick={handleBackToList} aria-label="Back to Assessments">
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="text-xl font-bold">{isNew ? 'New Assessment' : (template?.title || 'Edit Assessment')}</h1>
            {template && <p className="text-xs text-muted">{template.status} · {template.totalQuestionCount} question(s) · {template.totalMarks} marks</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {dirty && <span className="badge badge-warning">Unsaved changes</span>}
          {template && (
            <>
              <button className="btn btn-outline btn-sm" onClick={() => navigate(`/recruiter/assessments/${template.templateId}/preview`)}>
                <Eye size={14} /> Preview
              </button>
              {locked && (
                <button className="btn btn-outline btn-sm" onClick={handleClone}>
                  <Copy size={14} /> Clone as Draft
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {locked && template && (
        <div className="alert alert-warning">
          <Lock size={16} />
          <div>
            <strong>This assessment is read-only.</strong> It's {template.status === 'ARCHIVED' ? 'archived' : 'already assigned to at least one candidate'}, so its content and settings can no longer change — that would silently alter a test a candidate may already be taking or have completed. Use "Clone as Draft" above to base a new, editable copy on it.
          </div>
        </div>
      )}

      <div className="tabs">
        {TABS.map(t => (
          <button
            key={t.key}
            className={`tab ${activeTab === t.key ? 'active' : ''}`}
            disabled={isNew && t.key !== 'basic'}
            onClick={() => handleTabChange(t.key)}
            title={isNew && t.key !== 'basic' ? 'Save Basic Details first to unlock this tab' : undefined}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="card p-6">
        {activeTab === 'basic' && (
          <BasicDetailsTab
            template={template}
            locked={locked}
            onDirtyChange={setDirty}
            onCreated={handleCreated}
            onUpdated={t => handleUpdated(t, 'Basic details saved.')}
          />
        )}
        {activeTab === 'sections' && template && (
          <SectionsTab template={template} locked={locked} onChange={t => handleUpdated(t)} />
        )}
        {activeTab === 'settings' && template && (
          <SettingsTab
            template={template}
            locked={locked}
            onDirtyChange={setDirty}
            onUpdated={t => handleUpdated(t, 'Settings saved.')}
          />
        )}
        {activeTab === 'publish' && template && (
          <PublishTab
            template={template}
            publishing={publishing}
            publishErrors={publishErrors}
            onPublish={handlePublish}
            onJumpToSections={() => handleTabChange('sections')}
          />
        )}
      </div>
      {confirmDialog}
    </div>
  );
};

export default AssessmentBuilder;
