import React, { useState, useEffect } from 'react';
import { Calendar, Video, Clock, Building2, ExternalLink } from 'lucide-react';
import { interviewService, type Interview } from '../../../api/interviewService';
import { jobService } from '../../../api/jobService';
import { useToast } from '../../../contexts/ToastContext';
import { useNavigate } from 'react-router-dom';
import { humanize } from '../../../utils/format';

const CandidateInterviews: React.FC = () => {
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [jobInfo, setJobInfo] = useState<Record<string, { title: string; companyName: string }>>({});
  const [loading, setLoading] = useState(true);
  const { error } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    fetchInterviews();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchInterviews = async () => {
    try {
      const res = await interviewService.getMyInterviews();
      const list = res.content || [];
      setInterviews(list);

      // The interview record only carries jobId, not a display title/company — resolve those
      // via the public job-details endpoint rather than pretending they're on the response.
      const uniqueJobIds = Array.from(new Set(list.map(i => i.jobId)));
      const jobs = await Promise.all(uniqueJobIds.map(id => jobService.getJob(id).catch(() => null)));
      const info: Record<string, { title: string; companyName: string }> = {};
      jobs.forEach(j => { if (j) info[j.id] = { title: j.title, companyName: j.companyName }; });
      setJobInfo(info);
    } catch (err) {
      console.error(err);
      error('Failed to load interviews.');
    } finally {
      setLoading(false);
    }
  };

  const upcomingInterviews = interviews.filter(i => new Date(i.scheduledStart) > new Date() && i.status !== 'CANCELLED');
  const pastInterviews = interviews.filter(i => new Date(i.scheduledStart) <= new Date() || i.status === 'CANCELLED');

  const renderInterviewList = (list: Interview[], isUpcoming: boolean) => (
    <div className="interview-list-grid">
      {list.map(interview => {
        const startDate = new Date(interview.scheduledStart);
        const endDate = new Date(interview.scheduledEnd);
        const durationStr = `${startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${endDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        const job = jobInfo[interview.jobId];

        return (
          <div key={interview.interviewId} className="card interview-card p-5 hover:shadow-md transition-shadow">
            <div className="flex justify-between items-start mb-4">
              <div className="flex gap-3">
                <div className="interview-date-box">
                  <span className="text-xs text-secondary-500 font-bold uppercase tracking-wider">{startDate.toLocaleString('default', { month: 'short' })}</span>
                  <span className="text-2xl font-black text-primary-600 leading-none mt-1">{startDate.getDate()}</span>
                </div>
                <div>
                  <h3 className="interview-card-title">{job?.title || 'Interview'}</h3>
                  <p className="text-sm text-secondary-600 font-medium flex items-center gap-1"><Building2 size={14} /> {job?.companyName || 'Company'}</p>
                </div>
              </div>
              <span className={`badge ${
                interview.status === 'SCHEDULED' ? 'badge-primary' :
                interview.status === 'COMPLETED' ? 'badge-success' : 'badge-secondary'
              }`}>
                {humanize(interview.status)}
              </span>
            </div>

            <div className="space-y-2 mb-5">
              <div className="flex items-center gap-2 text-sm text-secondary-700">
                <div className="interview-meta-icon"><Clock size={12} /></div>
                <span className="font-medium">{durationStr}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-secondary-700">
                <div className="interview-meta-icon"><Calendar size={12} /></div>
                <span className="font-medium">{humanize(interview.roundType)} Round</span>
              </div>
            </div>

            <div className="interview-actions-row">
              {interview.meetingUrl && isUpcoming && interview.status === 'SCHEDULED' ? (
                <a href={interview.meetingUrl} target="_blank" rel="noreferrer" className="btn btn-primary flex-1">
                  <Video size={16} /> Join Meeting
                </a>
              ) : (
                <button className="btn btn-secondary flex-1" disabled>
                  <Video size={16} /> No Link
                </button>
              )}
              <button
                onClick={() => navigate(`/candidate/applications/${interview.applicationId}`)}
                className="btn btn-outline btn-icon"
                title="View Application"
              >
                <ExternalLink size={16} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold">My Interviews</h1>
        <p className="text-muted">Manage your upcoming and past interview schedules.</p>
      </div>

      {loading ? (
        <div className="interview-list-grid">
          {[1, 2, 3, 4].map(i => <div key={i} className="skeleton h-48 rounded-xl"></div>)}
        </div>
      ) : interviews.length > 0 ? (
        <>
          {upcomingInterviews.length > 0 && (
            <div>
              <h2 className="text-lg font-bold mb-4 flex items-center gap-2 text-primary-900">
                <Calendar size={20} className="text-primary-600" /> Upcoming
              </h2>
              {renderInterviewList(upcomingInterviews, true)}
            </div>
          )}

          {pastInterviews.length > 0 && (
            <div>
              <h2 className="text-lg font-bold mb-4 flex items-center gap-2 text-secondary-900 mt-8">
                <Clock size={20} className="text-secondary-500" /> Past & Cancelled
              </h2>
              {renderInterviewList(pastInterviews, false)}
            </div>
          )}
        </>
      ) : (
        <div className="empty-state card">
          <Video className="empty-state-icon" />
          <div className="empty-state-title">No interviews scheduled</div>
          <div className="empty-state-text">When recruiters schedule interviews with you, they will appear here.</div>
          <button onClick={() => navigate('/jobs')} className="btn btn-primary mt-2">Find Jobs</button>
        </div>
      )}
    </div>
  );
};

export default CandidateInterviews;
