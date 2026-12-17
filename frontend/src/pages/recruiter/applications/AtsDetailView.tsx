import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Briefcase, FileText, MapPin } from 'lucide-react';
import { applicationService } from '../../../api/applicationService';
import type { Application } from '../../../api/applicationService';
import { atsService } from '../../../api/atsService';
import type { AtsResult } from '../../../api/atsService';
import { resumeService } from '../../../api/resumeService';
import { getErrorMessage } from '../../../api/client';
import { useToast } from '../../../contexts/ToastContext';
import AtsScoreBadge from '../../../components/applications/AtsScoreBadge';
import AtsCategoryRow from '../../../components/applications/AtsCategoryRow';
import SkillMatchPills from '../../../components/applications/SkillMatchPills';
import { humanize } from '../../../utils/format';

const STATUS_ACTIONS: Record<string, (id: string) => Promise<unknown>> = {
  UNDER_REVIEW: applicationService.review,
  SHORTLISTED: applicationService.shortlist,
  REJECTED: applicationService.reject,
};

const AtsDetailView: React.FC = () => {
  const { applicationId } = useParams<{ applicationId: string }>();
  const navigate = useNavigate();
  const { success, error } = useToast();

  const [application, setApplication] = useState<Application | null>(null);
  const [atsResult, setAtsResult] = useState<AtsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionPending, setActionPending] = useState(false);

  const fetchData = useCallback(async () => {
    if (!applicationId) return;
    setLoading(true);
    try {
      const app = await applicationService.getApp(applicationId);
      setApplication(app);
    } catch (err) {
      error(getErrorMessage(err));
    }
    try {
      const result = await atsService.getResult(applicationId);
      setAtsResult(result);
    } catch {
      // Not scored yet, or scoring failed — AtsScoreBadge below already renders a clear,
      // non-alarming state for that; nothing further to show in this section.
      setAtsResult(null);
    } finally {
      setLoading(false);
    }
  }, [applicationId, error]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleAction = async (status: 'UNDER_REVIEW' | 'SHORTLISTED' | 'REJECTED') => {
    if (!applicationId) return;
    const action = STATUS_ACTIONS[status];
    setActionPending(true);
    try {
      await action(applicationId);
      success(`Applicant moved to ${humanize(status).toLowerCase()}.`);
      await fetchData();
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setActionPending(false);
    }
  };

  const handleViewResume = async () => {
    if (!application?.resumeId) {
      error('This applicant did not attach a resume.');
      return;
    }
    try {
      await resumeService.openResume(application.resumeId);
    } catch (err) {
      error(getErrorMessage(err));
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="skeleton h-10 w-48" />
        <div className="skeleton skeleton-card" />
      </div>
    );
  }

  if (!application) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="empty-state p-12">
          <div className="empty-state-title">Application not found</div>
        </div>
      </div>
    );
  }

  const name = application.candidateName?.trim() || 'Candidate';
  const nextActions: { label: string; status: 'UNDER_REVIEW' | 'SHORTLISTED' | 'REJECTED' }[] =
    application.status === 'SUBMITTED'
      ? [{ label: 'Move to Review', status: 'UNDER_REVIEW' }, { label: 'Reject', status: 'REJECTED' }]
      : application.status === 'UNDER_REVIEW'
      ? [{ label: 'Shortlist', status: 'SHORTLISTED' }, { label: 'Reject', status: 'REJECTED' }]
      : [];

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <button onClick={() => navigate(-1)} className="btn btn-ghost btn-sm">
        <ArrowLeft size={16} className="mr-1" /> Back to applicants
      </button>

      {/* Header */}
      <div className="card p-6">
        <div className="row-stack-sm justify-between gap-4" style={{ alignItems: 'flex-start' }}>
          <div className="flex gap-4">
            {application.candidateProfileImageUrl ? (
              <img src={application.candidateProfileImageUrl} alt={name} className="w-16 h-16 rounded-full object-cover" />
            ) : (
              <div className="w-16 h-16 rounded-full bg-primary-100 flex items-center justify-center font-bold text-2xl text-primary-700">
                {name.charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="text-xl font-bold text-primary-900">{name}</h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted mt-1">
                <span className="flex items-center gap-1"><Briefcase size={14} /> {application.jobTitle || 'Applied role'}</span>
                {application.candidateLocation && <span className="flex items-center gap-1"><MapPin size={14} /> {application.candidateLocation}</span>}
              </div>
              {application.candidateEmail && (
                <a href={`mailto:${application.candidateEmail}`} className="text-sm text-primary-600 hover:underline mt-1 inline-block">
                  {application.candidateEmail}
                </a>
              )}
            </div>
          </div>
          <AtsScoreBadge status={atsResult?.status} score={atsResult?.overallScore} category={atsResult?.category} variant="full" />
        </div>
      </div>

      {/* ATS Analysis */}
      {atsResult && atsResult.status === 'SCORED' && (
        <div className="card p-6">
          <h2 className="text-lg font-bold text-primary-900 mb-1">ATS Analysis</h2>
          {atsResult.recommendation && <p className="text-sm text-muted mb-4">{atsResult.recommendation}</p>}

          <div className="grid grid-cols-2-collapse gap-6 mb-4">
            <div>
              <h3 className="text-sm font-bold text-secondary-700 mb-2">Required Skills</h3>
              <SkillMatchPills matched={atsResult.matchedRequiredSkills} missing={atsResult.missingRequiredSkills} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-secondary-700 mb-2">Preferred Skills</h3>
              <SkillMatchPills matched={atsResult.matchedPreferredSkills} missing={atsResult.missingPreferredSkills} />
            </div>
          </div>

          <h3 className="text-sm font-bold text-secondary-700 mb-1 mt-4">Score Breakdown</h3>
          <AtsCategoryRow category={atsResult.requiredSkills} />
          <AtsCategoryRow category={atsResult.preferredSkills} />
          <AtsCategoryRow category={atsResult.experience} />
          <AtsCategoryRow category={atsResult.education} />
          <AtsCategoryRow category={atsResult.projects} />
          <AtsCategoryRow category={atsResult.domain} />
          <AtsCategoryRow category={atsResult.certifications} />
        </div>
      )}

      {/* Resume + Actions */}
      <div className="card p-6 row-stack-sm justify-between gap-4">
        <button className="btn btn-outline" onClick={handleViewResume} disabled={!application.resumeId}>
          <FileText size={16} className="mr-1" /> View Resume
        </button>

        <div className="flex gap-2">
          {nextActions.length > 0 ? (
            nextActions.map(a => (
              <button
                key={a.status}
                className={`btn btn-sm ${a.status === 'REJECTED' ? 'btn-outline' : 'btn-primary'}`}
                disabled={actionPending}
                onClick={() => handleAction(a.status)}
              >
                {actionPending ? 'Saving…' : a.label}
              </button>
            ))
          ) : (
            <span className="text-sm text-muted italic">No further action for status: {application.status}</span>
          )}
        </div>
      </div>
    </div>
  );
};

export default AtsDetailView;
