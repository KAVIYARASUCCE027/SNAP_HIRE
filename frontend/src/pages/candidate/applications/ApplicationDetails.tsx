import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, MapPin, Clock, Calendar, CheckCircle2, XCircle } from 'lucide-react';
import { applicationService, type Application } from '../../../api/applicationService';
import { interviewService, type Interview } from '../../../api/interviewService';
import { jobService, type Job } from '../../../api/jobService';
import { useToast } from '../../../contexts/ToastContext';
import CompanyLogo from '../../../components/jobs/CompanyLogo';
import { formatApplicationStatus, formatDate, formatDateTime, humanize } from '../../../utils/format';

/* Matches the real Application['status'] union — the previous version checked against
 * invented values (APPLIED/REVIEWING/INTERVIEW/OFFERED) that the backend never sends,
 * so the pipeline tracker below silently fell through to "unknown" for every real application. */
const STATUS_STYLE: Record<string, string> = {
  SUBMITTED: 'bg-secondary-100 text-secondary-700 border-secondary-200',
  UNDER_REVIEW: 'bg-warning-50 text-warning-700 border-warning-200',
  SHORTLISTED: 'bg-info-50 text-info-600 border-info-100',
  HIRED: 'bg-success-100 text-success-800 border-success-200',
  REJECTED: 'bg-danger-50 text-danger-700 border-danger-200',
  WITHDRAWN: 'bg-secondary-100 text-secondary-500 border-secondary-200',
};

const TIMELINE_STEPS = ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'HIRED'];

const ApplicationDetails: React.FC = () => {
  const { applicationId } = useParams<{ applicationId: string }>();
  const navigate = useNavigate();
  const { error } = useToast();

  const [application, setApplication] = useState<Application | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (applicationId) {
      fetchData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationId]);

  const fetchData = async () => {
    try {
      const appData = await applicationService.getApp(applicationId!);
      setApplication(appData);

      // Candidates' applications come back without the job's title/company, so fetch the posting.
      const [jobData, interRes] = await Promise.all([
        jobService.getJob(appData.jobId).catch(() => null),
        interviewService.getMyInterviews().catch(() => ({ content: [] as Interview[] })),
      ]);
      setJob(jobData);
      setInterviews((interRes.content || []).filter((i) => i.applicationId === applicationId));
    } catch {
      error("We couldn't load that application.");
      navigate('/candidate/applications');
    } finally {
      setLoading(false);
    }
  };

  const getTimelineIndex = (status: string) => {
    if (status === 'REJECTED' || status === 'WITHDRAWN') return -1;
    return TIMELINE_STEPS.indexOf(status);
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto p-4">
        <div className="skeleton h-8 w-32 mb-6"></div>
        <div className="skeleton h-48 rounded-xl mb-6"></div>
        <div className="skeleton h-64 rounded-xl"></div>
      </div>
    );
  }

  if (!application) return null;

  const currentStepIndex = getTimelineIndex(application.status);
  const isTerminalNonHire = application.status === 'REJECTED' || application.status === 'WITHDRAWN';

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <button
        onClick={() => navigate('/candidate/applications')}
        className="btn btn-ghost btn-sm font-medium text-secondary-600 hover:text-primary px-0"
        style={{ gap: '0.25rem' }}
      >
        <ArrowLeft size={16} /> Back to Applications
      </button>

      {/* Header Card */}
      <div className="card p-8">
        <div className="row-stack-sm justify-between gap-4 mb-6" style={{ alignItems: 'flex-start' }}>
          <div className="flex gap-4 items-start">
            <div className="app-detail-avatar w-16 h-16 rounded-xl flex items-center justify-center flex-shrink-0">
              <CompanyLogo name={job?.companyName || application.companyName} size={34} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-primary-900 mb-1">{job?.title || application.jobTitle || 'Job details unavailable'}</h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-secondary-600 font-medium">
                {(job?.companyName || application.companyName) && (
                  <>
                    <span className="flex items-center gap-1"><Building2 size={14} /> {job?.companyName || application.companyName}</span>
                    <span>•</span>
                  </>
                )}
                {job?.location && (
                  <>
                    <span className="flex items-center gap-1"><MapPin size={14} /> {job.location}</span>
                    <span>•</span>
                  </>
                )}
                <span className="flex items-center gap-1"><Clock size={14} /> Applied {formatDate(application.appliedAt || application.createdAt)}</span>
              </div>
            </div>
          </div>

          <div className={`app-detail-status-pill ${STATUS_STYLE[application.status] || 'bg-secondary-100 text-secondary-700 border-secondary-200'}`}>
            {formatApplicationStatus(application.status)}
          </div>
        </div>

        {/* Pipeline Tracker */}
        <div className="mt-8 pt-6 border-t border-light">
          <h3 className="font-bold text-sm text-secondary-800 uppercase tracking-wider mb-6">Application Progress</h3>

          {isTerminalNonHire ? (
            <div className={`p-4 rounded-xl flex items-center gap-3 ${application.status === 'REJECTED' ? 'bg-danger-50 border border-danger-100 text-danger-700' : 'bg-muted border border-light text-secondary-700'}`}>
              <XCircle size={20} className="flex-shrink-0" />
              <p className="text-sm font-medium">
                {application.status === 'REJECTED'
                  ? 'Unfortunately, the company has decided to move forward with other candidates for this position.'
                  : 'This application was withdrawn and is no longer active.'}
              </p>
            </div>
          ) : (
            <div className="relative">
              <div className="app-pipeline-track">
                <div className="app-pipeline-fill" style={{ width: `${(Math.max(0, currentStepIndex) / (TIMELINE_STEPS.length - 1)) * 100}%` }} />
              </div>

              <div className="app-pipeline-steps">
                {TIMELINE_STEPS.map((step, index) => {
                  const isCompleted = index <= currentStepIndex;
                  const isCurrent = index === currentStepIndex;

                  return (
                    <div key={step} className="app-pipeline-step-col">
                      <div className={`app-pipeline-dot ${isCompleted ? 'app-pipeline-dot-done' : isCurrent ? 'app-pipeline-dot-current' : 'app-pipeline-dot-pending'}`}>
                        {isCompleted ? <CheckCircle2 size={16} /> : index + 1}
                      </div>
                      <span className={`app-pipeline-label ${isCompleted ? 'app-pipeline-label-done' : 'app-pipeline-label-pending'}`}>
                        {formatApplicationStatus(step)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid-cols-2-collapse grid gap-6">
        {/* Interviews Section */}
        <div className="card p-6">
          <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
            <Calendar size={18} className="text-primary-600" /> Interviews
          </h3>

          {interviews.length > 0 ? (
            <div className="space-y-3">
              {interviews.map(interview => {
                const date = new Date(interview.scheduledStart);
                return (
                  <div key={interview.interviewId} className="p-3 border border-light rounded-xl bg-muted">
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <h4 className="font-bold text-sm">{humanize(interview.roundType)} Round</h4>
                        <p className="text-xs text-muted flex items-center gap-1 mt-1">
                          <Clock size={12} /> {formatDateTime(date)}
                        </p>
                      </div>
                      <span className={`badge ${interview.status === 'SCHEDULED' ? 'badge-primary' : 'badge-secondary'}`}>
                        {humanize(interview.status)}
                      </span>
                    </div>
                    {interview.meetingUrl && (
                      <div className="mt-3 pt-3 border-t border-light">
                        <a href={interview.meetingUrl} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm w-full">
                          Join Meeting
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8">
              <Calendar size={24} className="text-secondary-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-secondary-600">No interviews scheduled</p>
              <p className="text-xs text-muted mt-1">If shortlisted, interview invites will appear here.</p>
            </div>
          )}
        </div>

        {/* Application Data */}
        <div className="card p-6">
          <h3 className="font-bold text-lg mb-4">Application Details</h3>
          <div className="space-y-4">
            <div>
              <p className="text-xs text-muted font-medium mb-1 uppercase tracking-wider">Cover Letter / Message</p>
              <div className="p-3 bg-muted border border-light rounded-lg text-sm text-secondary-800 italic">
                {application.coverLetter || "No cover letter provided."}
              </div>
            </div>

            <div className="pt-4 border-t border-light flex justify-between items-center">
              <div>
                <p className="text-xs text-muted font-medium mb-1 uppercase tracking-wider">Application ID</p>
                <p className="text-sm font-mono text-secondary-900" style={{ wordBreak: 'break-all' }}>{application.id}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ApplicationDetails;
