import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Eye, Rocket } from 'lucide-react';
import type { AssessmentTemplate } from '../../../../api/assessmentService';

interface Props {
  template: AssessmentTemplate;
  publishing: boolean;
  publishErrors: string[] | null;
  onPublish: () => void;
  onJumpToSections: () => void;
}

/**
 * Deliberately does not re-implement the backend's publish-validation rules (which question type
 * needs what to be complete) — it only displays whatever AssessmentTemplateService#publishTemplate
 * actually rejected the request for, verbatim. The backend is the sole source of truth for what
 * "ready to publish" means; duplicating that logic here would be exactly the second, divergent
 * copy the project's own instructions warn against.
 */
const PublishTab: React.FC<Props> = ({ template, publishing, publishErrors, onPublish, onJumpToSections }) => {
  const navigate = useNavigate();

  return (
    <div className="space-y-6" style={{ maxWidth: '38rem' }}>
      <div>
        <h3 className="font-bold text-lg mb-3">Summary</h3>
        <div className="grid grid-cols-2 gap-3">
          <div className="stat-card">
            <div className="stat-card-value">{template.sections.length}</div>
            <div className="stat-card-label">Sections</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-value">{template.totalQuestionCount}</div>
            <div className="stat-card-label">Questions</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-value">{template.totalMarks}</div>
            <div className="stat-card-label">Total Marks</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-value">{template.durationMinutes ?? '—'}</div>
            <div className="stat-card-label">Minutes</div>
          </div>
        </div>
      </div>

      <button className="btn btn-outline" onClick={() => navigate(`/recruiter/assessments/${template.templateId}/preview`)}>
        <Eye size={16} /> Preview as a Candidate Would See It
      </button>

      {publishErrors && publishErrors.length > 0 && (
        <div className="alert alert-error" style={{ alignItems: 'flex-start' }}>
          <AlertTriangle size={16} style={{ marginTop: '0.125rem', flexShrink: 0 }} />
          <div>
            <strong>This assessment isn't ready to publish yet:</strong>
            <ul className="list-disc" style={{ marginTop: '0.375rem' }}>
              {publishErrors.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
            <button className="btn btn-outline btn-sm mt-3" onClick={onJumpToSections}>Go to Sections &amp; Questions</button>
          </div>
        </div>
      )}

      {template.status === 'DRAFT' ? (
        <button className="btn btn-success btn-lg" onClick={onPublish} disabled={publishing}>
          <Rocket size={16} /> {publishing ? 'Publishing…' : 'Publish Assessment'}
        </button>
      ) : template.status === 'PUBLISHED' ? (
        <div className="alert alert-success">
          <CheckCircle2 size={16} /> This assessment is published and can be assigned to shortlisted candidates.
        </div>
      ) : (
        <div className="alert alert-warning">
          This assessment is archived and can no longer be published or assigned. Clone it to create an editable copy.
        </div>
      )}
    </div>
  );
};

export default PublishTab;
