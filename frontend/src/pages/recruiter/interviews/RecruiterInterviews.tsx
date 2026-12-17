import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, Video, Clock, Users, Plus, X } from 'lucide-react';
import { interviewService, type Interview, type InterviewRequest } from '../../../api/interviewService';
import { jobService } from '../../../api/jobService';
import { applicationService, type Application } from '../../../api/applicationService';
import { useToast } from '../../../contexts/ToastContext';
import useAuthStore from '../../../store/authStore';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import { formatDate, humanize } from '../../../utils/format';

const ROUND_TYPES = ['TECHNICAL', 'HR', 'MANAGERIAL', 'BEHAVIORAL', 'SYSTEM_DESIGN', 'CODING', 'CULTURAL', 'FINAL', 'OTHER'];
const LOCATION_TYPES = [
  { value: 'ONLINE', label: 'Video Call' },
  { value: 'PHONE', label: 'Phone Call' },
  { value: 'IN_PERSON', label: 'In Person' },
];

/* ── Schedule Interview modal ── */
const ScheduleInterviewModal: React.FC<{ recruiterId: string; onClose: () => void; onScheduled: () => void }> = ({ recruiterId, onClose, onScheduled }) => {
  const { error, success } = useToast();
  const [applications, setApplications] = useState<Application[]>([]);
  const [loadingApps, setLoadingApps] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [applicationId, setApplicationId] = useState('');
  const [roundNumber, setRoundNumber] = useState(1);
  const [roundType, setRoundType] = useState('TECHNICAL');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [locationType, setLocationType] = useState('ONLINE');
  const [location, setLocation] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');

  // The backend requires an IANA timezone string — the browser's own zone is the only honest default.
  const timezone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);

  useEffect(() => {
    // Scheduling only makes sense against candidates already shortlisted for a role.
    applicationService.getMyApplicants(0, 100, 'SHORTLISTED')
      .then(res => setApplications(res.content || []))
      .catch(() => setApplications([]))
      .finally(() => setLoadingApps(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applicationId) { error('Select which candidate this interview is for.'); return; }
    if (!date || !startTime || !endTime) { error('Set a date and start/end time.'); return; }
    const scheduledStart = new Date(`${date}T${startTime}`);
    const scheduledEnd = new Date(`${date}T${endTime}`);
    if (scheduledEnd <= scheduledStart) { error('End time must be after start time.'); return; }
    if (scheduledStart <= new Date()) { error('Interview time must be in the future.'); return; }
    if (locationType === 'ONLINE' && !meetingUrl.trim()) { error('Add a meeting link for a video call interview.'); return; }
    if (locationType !== 'ONLINE' && !location.trim()) { error(locationType === 'PHONE' ? 'Add a phone number.' : 'Add a location.'); return; }

    // interview-service requires the applicant as a CANDIDATE participant (matching the
    // application's candidateId) plus at least one INTERVIEWER; without the candidate every
    // scheduling attempt was rejected.
    const candidateId = applications.find(a => a.id === applicationId)?.candidateId;
    if (!candidateId) { error("Couldn't identify the candidate for this application. Refresh and try again."); return; }

    setSubmitting(true);
    try {
      const payload: InterviewRequest = {
        applicationId,
        roundNumber,
        roundType,
        title: title.trim() || `${humanize(roundType)} Round`,
        description: description.trim() || undefined,
        scheduledStart: scheduledStart.toISOString(),
        scheduledEnd: scheduledEnd.toISOString(),
        timezone,
        locationType,
        location: location.trim() || undefined,
        meetingUrl: meetingUrl.trim() || undefined,
        participants: [
          { userId: candidateId, role: 'CANDIDATE' },
          { userId: recruiterId, role: 'INTERVIEWER' },
        ],
      };
      await interviewService.schedule(payload);
      success('Interview scheduled.');
      onScheduled();
    } catch (err: any) {
      error(err?.response?.data?.message || 'Failed to schedule interview.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-content modal-md" role="dialog" aria-modal="true">
        <div className="modal-header">
          <h3 className="font-bold text-lg">Schedule Interview</h3>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body space-y-4">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Candidate *</label>
              {loadingApps ? (
                <div className="skeleton h-10 rounded-lg" />
              ) : applications.length === 0 ? (
                <p className="form-hint">No shortlisted candidates yet. Shortlist an applicant from Applicant Tracking first.</p>
              ) : (
                <select className="form-select" value={applicationId} onChange={e => setApplicationId(e.target.value)} required>
                  <option value="">Select a candidate…</option>
                  {applications.map(a => (
                    <option key={a.id} value={a.id}>{a.candidateName || 'Candidate'} — {a.jobTitle || 'Role'}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="job-form-grid-2">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Round Type *</label>
                <select className="form-select" value={roundType} onChange={e => setRoundType(e.target.value)}>
                  {ROUND_TYPES.map(t => <option key={t} value={t}>{humanize(t)}</option>)}
                </select>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Round Number *</label>
                <input type="number" min={1} className="form-input" value={roundNumber} onChange={e => setRoundNumber(Number(e.target.value))} required />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Title</label>
              <input type="text" className="form-input" value={title} onChange={e => setTitle(e.target.value)} placeholder={`e.g. ${humanize(roundType)} Round`} />
            </div>

            <div className="job-form-grid-3">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Date *</label>
                <input type="date" className="form-input" value={date} onChange={e => setDate(e.target.value)} min={new Date().toISOString().split('T')[0]} required />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Start Time *</label>
                <input type="time" className="form-input" value={startTime} onChange={e => setStartTime(e.target.value)} required />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">End Time *</label>
                <input type="time" className="form-input" value={endTime} onChange={e => setEndTime(e.target.value)} required />
              </div>
            </div>
            <p className="form-hint" style={{ marginTop: '-0.5rem' }}>Timezone: {timezone}</p>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Format *</label>
              <select className="form-select" value={locationType} onChange={e => setLocationType(e.target.value)}>
                {LOCATION_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>

            {locationType === 'ONLINE' ? (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Meeting Link *</label>
                <input type="url" className="form-input" value={meetingUrl} onChange={e => setMeetingUrl(e.target.value)} placeholder="https://meet.google.com/..." />
              </div>
            ) : (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">{locationType === 'PHONE' ? 'Phone Number' : 'Location'} *</label>
                <input type="text" className="form-input" value={location} onChange={e => setLocation(e.target.value)} placeholder={locationType === 'PHONE' ? '+91 98765 43210' : 'Office address'} />
              </div>
            )}

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Notes for interviewer</label>
              <textarea className="form-textarea" value={description} onChange={e => setDescription(e.target.value)} placeholder="Optional notes about focus areas, panel, etc." />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting || loadingApps || applications.length === 0}>
              {submitting ? 'Scheduling…' : 'Schedule Interview'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ── Main page ── */
const RecruiterInterviews: React.FC = () => {
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [jobTitles, setJobTitles] = useState<Record<string, string>>({});
  const [candidateNames, setCandidateNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Interview | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const { error, success } = useToast();
  const { user } = useAuthStore();

  useEffect(() => {
    fetchInterviews();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchInterviews = async () => {
    setLoading(true);
    try {
      // /interviews/me is candidate-only server-side, so a recruiter's list can't come from a single
      // call — fan out across their own jobs instead, the same pattern RecruiterApplications uses.
      const jobsPage = await jobService.getMyJobs(0, 50);
      const jobs = jobsPage.content || [];
      const titleMap: Record<string, string> = {};
      jobs.forEach(j => { titleMap[j.id] = j.title; });
      setJobTitles(titleMap);

      const perJob = await Promise.all(
        jobs.map(j => interviewService.getJobInterviews(j.id, 0, 50).then(p => p.content || []).catch(() => [] as Interview[]))
      );
      const all = perJob.flat().sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime());
      setInterviews(all);

      // The interview record only carries candidateId, not a display name — resolve names via
      // the linked application, which already carries candidateName.
      const uniqueAppIds = Array.from(new Set(all.map(i => i.applicationId)));
      const apps = await Promise.all(uniqueAppIds.map(id => applicationService.getApp(id).catch(() => null)));
      const nameMap: Record<string, string> = {};
      apps.forEach(a => { if (a) nameMap[a.id] = a.candidateName || 'Candidate'; });
      setCandidateNames(nameMap);
    } catch (err) {
      console.error(err);
      error('Failed to load interviews.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await interviewService.cancel(cancelTarget.interviewId);
      success('Interview cancelled.');
      setCancelTarget(null);
      fetchInterviews();
    } catch (err: any) {
      error(err?.response?.data?.message || 'Failed to cancel interview.');
    } finally {
      setCancelling(false);
    }
  };

  const upcomingInterviews = interviews.filter(i => new Date(i.scheduledStart) > new Date() && i.status !== 'CANCELLED');
  const pastInterviews = interviews.filter(i => new Date(i.scheduledStart) <= new Date() || i.status === 'CANCELLED');

  const renderInterviewList = (list: Interview[]) => (
    <div className="interview-list-grid">
      {list.map(interview => {
        const startDate = new Date(interview.scheduledStart);
        const endDate = new Date(interview.scheduledEnd);
        const durationStr = `${startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${endDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

        return (
          <div key={interview.interviewId} className="card interview-card p-5 hover:shadow-md transition-shadow">
            <div className="flex justify-between items-start mb-4">
              <div className="flex gap-3">
                <div className="interview-date-box">
                  <span className="text-xs text-secondary-500 font-bold uppercase tracking-wider">{startDate.toLocaleString('default', { month: 'short' })}</span>
                  <span className="text-2xl font-black text-primary-600 leading-none mt-1">{startDate.getDate()}</span>
                </div>
                <div>
                  <h3 className="interview-card-title">{jobTitles[interview.jobId] || 'Role'}</h3>
                  <p className="text-sm text-secondary-600 font-medium flex items-center gap-1"><Users size={14} /> {candidateNames[interview.applicationId] || 'Candidate'}</p>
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
              {interview.meetingUrl ? (
                <a href={interview.meetingUrl} target="_blank" rel="noreferrer" className="btn btn-primary flex-1">
                  <Video size={16} /> Start Meeting
                </a>
              ) : (
                <button className="btn btn-secondary flex-1" disabled>
                  <Video size={16} /> No Link Generated
                </button>
              )}
              {interview.status === 'SCHEDULED' && (
                <button className="btn btn-outline" onClick={() => setCancelTarget(interview)}>Cancel</button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="row-stack-sm justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Interviews</h1>
          <p className="text-muted">Manage your scheduled interviews with candidates.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowScheduleModal(true)}>
          <Plus size={18} /> Schedule Interview
        </button>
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
              {renderInterviewList(upcomingInterviews)}
            </div>
          )}

          {pastInterviews.length > 0 && (
            <div>
              <h2 className="text-lg font-bold mb-4 flex items-center gap-2 text-secondary-900 mt-8">
                <Clock size={20} className="text-secondary-500" /> Past & Cancelled
              </h2>
              {renderInterviewList(pastInterviews)}
            </div>
          )}
        </>
      ) : (
        <div className="empty-state card border-dashed border-2">
          <Calendar className="empty-state-icon" />
          <div className="empty-state-title">No interviews scheduled</div>
          <div className="empty-state-text">You don't have any upcoming interviews scheduled with candidates.</div>
          <button className="btn btn-primary mt-2" onClick={() => setShowScheduleModal(true)}>
            <Plus size={16} /> Schedule your first interview
          </button>
        </div>
      )}

      {showScheduleModal && (
        <ScheduleInterviewModal
          recruiterId={user?.id || ''}
          onClose={() => setShowScheduleModal(false)}
          onScheduled={() => { setShowScheduleModal(false); fetchInterviews(); }}
        />
      )}

      <ConfirmDialog
        open={cancelTarget !== null}
        title="Cancel this interview?"
        message={cancelTarget ? `This cancels the ${humanize(cancelTarget.roundType)} round scheduled for ${formatDate(cancelTarget.scheduledStart)}. Be sure to notify the candidate separately.` : ''}
        confirmLabel={cancelling ? 'Cancelling…' : 'Cancel Interview'}
        tone="danger"
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleCancel}
      />
    </div>
  );
};

export default RecruiterInterviews;
